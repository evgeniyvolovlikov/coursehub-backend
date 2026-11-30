import { InMemoryEngagementRepository } from '../__fixtures__/in-memory-engagement.repository';
import type { EngagementActor } from '../entities/engagement.entity';
import {
	CommentActionForbiddenException,
	CommentNotFoundException,
	CommentNotLikeableException,
	CommentNotReplyableException,
	EngagementTargetNotFoundException,
	InvalidCommentBodyException,
	InvalidCommentCursorException,
	LessonViewNotQualifiedException,
} from '../exceptions/engagement.exceptions';
import { COMMENT_FEED, commentPermissions } from '../utils/comment-feed';
import {
	COMMENT_BODY_MAX_LENGTH,
	isCommentListed,
	normalizeCommentBody,
} from '../utils/comment-policy';
import {
	LESSON_VIEW_RULE,
	effectiveLessonDuration,
	isLessonViewQualified,
	requiredWatchSeconds,
} from '../utils/view-policy';
import { CreateCommentUseCase } from './create-comment.use-case';
import { EditCommentUseCase } from './edit-comment.use-case';
import { GetCommentThreadUseCase } from './get-comment-thread.use-case';
import { GetEngagementSummaryUseCase } from './get-engagement-summary.use-case';
import { ListCommentRepliesUseCase } from './list-comment-replies.use-case';
import { ListLessonCommentsUseCase } from './list-lesson-comments.use-case';
import { ListMyLikesUseCase } from './list-my-likes.use-case';
import {
	GetUnreadNotificationsCountUseCase,
	ListNotificationsUseCase,
	MarkNotificationsReadUseCase,
} from './notifications.use-cases';
import { RecordArticleViewUseCase } from './record-article-view.use-case';
import { RecordLessonViewUseCase } from './record-lesson-view.use-case';
import { RemoveCommentUseCase } from './remove-comment.use-case';
import { ReplyToCommentUseCase } from './reply-to-comment.use-case';
import { RestoreCommentUseCase } from './restore-comment.use-case';
import { SetCommentLikeUseCase } from './set-comment-like.use-case';
import { SetLikeUseCase } from './set-like.use-case';

const ANNA: EngagementActor = { id: 'anna', role: 'USER' };
const BORIS: EngagementActor = { id: 'boris', role: 'USER' };
const ADMIN: EngagementActor = { id: 'admin', role: 'ADMIN' };
const NOW = new Date('2026-11-02T12:00:00.000Z');

function setup(): InMemoryEngagementRepository {
	return new InMemoryEngagementRepository()
		.addLesson('lesson', true, 600)
		.addLesson('draft-lesson', false)
		.addLesson('no-duration', true, 0)
		.addLessonInfo('lesson', 28, 'linkedSignal')
		.addArticle('article')
		.addArticle('draft-article', false)
		.addAuthor('anna', 'Анна')
		.addAuthor('boris', 'Борис')
		.addAuthor('admin', 'Админ');
}

describe('правила просмотра', () => {
	it.each([
		[0, LESSON_VIEW_RULE.MAX_REQUIRED_SECONDS],
		[Number.NaN, LESSON_VIEW_RULE.MAX_REQUIRED_SECONDS],
		[60, 15],
		[600, 30],
	])('длительность %p с → нужно %p с', (duration, required) => {
		expect(requiredWatchSeconds(duration)).toBe(required);
	});

	it('длительность из БД важнее присланной, мусор от плеера отбрасывается', () => {
		expect(effectiveLessonDuration(600, 10)).toBe(600);
		expect(effectiveLessonDuration(0, 6)).toBe(6);
		expect(effectiveLessonDuration(0, null)).toBe(0);
		expect(effectiveLessonDuration(0, 10 ** 9)).toBe(0);
	});

	it('просмотр больше длительности или отрицательный — подделка', () => {
		expect(isLessonViewQualified(30, 600)).toBe(true);
		expect(isLessonViewQualified(29, 600)).toBe(false);
		expect(isLessonViewQualified(100, 60)).toBe(false);
		expect(isLessonViewQualified(-1, 60)).toBe(false);
	});
});

describe('просмотры', () => {
	it('урок засчитывается после порога и один раз', async () => {
		const repo = setup();
		const view = new RecordLessonViewUseCase(repo);
		const report = { watchedSeconds: 30, durationSeconds: 600 };
		await view.execute('lesson', ANNA, report);
		const summary = await view.execute('lesson', ANNA, report);
		expect(summary).toMatchObject({ viewsCount: 1, viewedByMe: true });
	});

	it('мало посмотрел → 400; длительность берётся у плеера, если в БД 0', async () => {
		const repo = setup();
		const view = new RecordLessonViewUseCase(repo);
		await expect(
			view.execute('lesson', ANNA, { watchedSeconds: 5, durationSeconds: 600 }),
		).rejects.toBeInstanceOf(LessonViewNotQualifiedException);
		await expect(
			view.execute('no-duration', ANNA, { watchedSeconds: 2, durationSeconds: 6 }),
		).resolves.toMatchObject({ viewsCount: 1 });
	});

	it('админ не попадает в статистику, урок черновика скрыт от студента', async () => {
		const repo = setup();
		const view = new RecordLessonViewUseCase(repo);
		const report = { watchedSeconds: 0, durationSeconds: null };
		await expect(view.execute('draft-lesson', ADMIN, report)).resolves.toMatchObject({
			viewsCount: 0,
		});
		await expect(view.execute('draft-lesson', ANNA, report)).rejects.toBeInstanceOf(
			EngagementTargetNotFoundException,
		);
		await expect(view.execute('nope', ANNA, report)).rejects.toBeInstanceOf(
			EngagementTargetNotFoundException,
		);
	});

	it('статья засчитывается сразу, черновик → 404', async () => {
		const repo = setup();
		const view = new RecordArticleViewUseCase(repo);
		await expect(view.execute('article', ANNA)).resolves.toMatchObject({ viewsCount: 1 });
		await expect(view.execute('article', ADMIN)).resolves.toMatchObject({ viewsCount: 1 });
		await expect(view.execute('draft-article', ANNA)).rejects.toBeInstanceOf(
			EngagementTargetNotFoundException,
		);
	});
});

describe('лайки и счётчики', () => {
	it('лайк идемпотентен и снимается', async () => {
		const repo = setup();
		const like = new SetLikeUseCase(repo);
		await like.execute('LESSON', 'lesson', ANNA, true);
		await expect(like.execute('LESSON', 'lesson', ANNA, true)).resolves.toMatchObject({
			likesCount: 1,
			likedByMe: true,
		});
		await expect(like.execute('LESSON', 'lesson', ANNA, false)).resolves.toMatchObject({
			likesCount: 0,
		});
	});

	it('лайк админа не пишется', async () => {
		const repo = setup();
		await expect(
			new SetLikeUseCase(repo).execute('ARTICLE', 'article', ADMIN, true),
		).resolves.toMatchObject({ likesCount: 0 });
	});

	it('счётчики видны гостю, черновик статьи — только админу', async () => {
		const repo = setup();
		const summary = new GetEngagementSummaryUseCase(repo);
		await expect(summary.execute('LESSON', 'lesson', null)).resolves.toMatchObject({
			likedByMe: false,
		});
		await expect(summary.execute('ARTICLE', 'draft-article', null)).rejects.toBeInstanceOf(
			EngagementTargetNotFoundException,
		);
		await expect(summary.execute('ARTICLE', 'draft-article', ADMIN)).resolves.toBeDefined();
	});

	it('«Понравилось»: только опубликованное', async () => {
		const repo = setup();
		const like = new SetLikeUseCase(repo);
		await like.execute('LESSON', 'lesson', ANNA, true);
		await like.execute('ARTICLE', 'article', ANNA, true);
		const likes = await new ListMyLikesUseCase(repo).execute(ANNA);
		expect(likes.lessons.items.map((item) => item.number)).toEqual([28]);
		expect(likes.articles.total).toBe(1);
	});
});

describe('текст комментария', () => {
	it('нормализуется: переводы строк, управляющие символы, пустые строки', () => {
		expect(normalizeCommentBody('  a\r\nb\u0007  \n\n\n\n\nc  ')).toBe('a\nb\n\n\nc');
	});

	it('пустой и слишком длинный → 400', async () => {
		const create = new CreateCommentUseCase(setup());
		await expect(create.execute('lesson', ANNA, '   ')).rejects.toBeInstanceOf(
			InvalidCommentBodyException,
		);
		await expect(
			create.execute('lesson', ANNA, 'x'.repeat(COMMENT_BODY_MAX_LENGTH + 1)),
		).rejects.toBeInstanceOf(InvalidCommentBodyException);
	});
});

describe('комментарии', () => {
	it('создание, ответ в ветку корня и уведомление автору', async () => {
		const repo = setup();
		const root = await new CreateCommentUseCase(repo).execute('lesson', ANNA, 'Вопрос');
		const reply = new ReplyToCommentUseCase(repo);
		const first = await reply.execute(root.id, BORIS, 'Ответ');
		const nested = await reply.execute(first.id, ANNA, 'Спасибо');

		expect(first.parentId).toBe(root.id);
		expect(nested.parentId).toBe(root.id);
		expect(nested.replyTo?.id).toBe(first.id);
		// Анне — ответ Бориса, Борису — ответ Анны; себе уведомлений нет
		await expect(
			new GetUnreadNotificationsCountUseCase(repo).execute(ANNA),
		).resolves.toEqual({ unreadCount: 1 });
		await reply.execute(root.id, ANNA, 'Дополню');
		await expect(
			new GetUnreadNotificationsCountUseCase(repo).execute(ANNA),
		).resolves.toEqual({ unreadCount: 1 });
	});

	it('гость читает ленту, урок черновика скрыт', async () => {
		const repo = setup();
		await new CreateCommentUseCase(repo).execute('lesson', ANNA, 'Привет');
		const list = new ListLessonCommentsUseCase(repo);
		const page = await list.execute('lesson', null);
		expect(page.items).toHaveLength(1);
		expect(page.items[0]?.permissions.canReply).toBe(false);
		await expect(list.execute('draft-lesson', null)).rejects.toBeInstanceOf(
			EngagementTargetNotFoundException,
		);
	});

	it('лента листается курсором, мусорный курсор → 400', async () => {
		const repo = setup();
		const create = new CreateCommentUseCase(repo);
		for (let i = 0; i < 3; i++) await create.execute('lesson', ANNA, `#${i}`);

		const list = new ListLessonCommentsUseCase(repo);
		const first = await list.execute('lesson', null, { limit: 2 });
		expect(first.items.map((item) => item.body)).toEqual(['#2', '#1']);
		const second = await list.execute('lesson', null, {
			limit: 2,
			cursor: first.nextCursor ?? undefined,
		});
		expect(second.items.map((item) => item.body)).toEqual(['#0']);
		expect(second.nextCursor).toBeNull();

		await expect(list.execute('lesson', null, { cursor: '%%%' })).rejects.toBeInstanceOf(
			InvalidCommentCursorException,
		);
	});

	it('«Ещё ответы» и ветка до нужного ответа', async () => {
		const repo = setup();
		const root = await new CreateCommentUseCase(repo).execute('lesson', ANNA, 'Корень');
		const reply = new ReplyToCommentUseCase(repo);
		const ids: string[] = [];
		for (let i = 0; i < COMMENT_FEED.REPLIES_PREVIEW + 2; i++) {
			ids.push((await reply.execute(root.id, BORIS, `r${i}`)).id);
		}

		const replies = await new ListCommentRepliesUseCase(repo).execute(root.id, null, {
			limit: 2,
		});
		expect(replies.items.map((item) => item.body)).toEqual(['r0', 'r1']);
		expect(replies.nextCursor).not.toBeNull();

		const thread = new GetCommentThreadUseCase(repo);
		const toLast = await thread.execute(ids.at(-1) ?? '', ANNA);
		expect(toLast.id).toBe(root.id);
		expect(toLast.replies.at(-1)?.id).toBe(ids.at(-1));

		const fromRoot = await thread.execute(root.id, ANNA);
		expect(fromRoot.replies.length).toBeLessThanOrEqual(COMMENT_FEED.REPLIES_PREVIEW);
	});

	it('правка: только автор, тот же текст не помечается как изменённый', async () => {
		const repo = setup();
		const comment = await new CreateCommentUseCase(repo).execute('lesson', ANNA, 'Текст');
		const edit = new EditCommentUseCase(repo, () => NOW);

		await expect(edit.execute(comment.id, ANNA, 'Текст ')).resolves.toMatchObject({
			editedAt: null,
		});
		await expect(edit.execute(comment.id, ANNA, 'Новый')).resolves.toMatchObject({
			body: 'Новый',
			editedAt: NOW,
		});
		await expect(edit.execute(comment.id, BORIS, 'Чужой')).rejects.toBeInstanceOf(
			CommentActionForbiddenException,
		);
		await expect(edit.execute('nope', ANNA, 'x')).rejects.toBeInstanceOf(
			CommentNotFoundException,
		);
	});

	it('автор удаляет: без ответов комментарий пропадает из ленты', async () => {
		const repo = setup();
		const comment = await new CreateCommentUseCase(repo).execute('lesson', ANNA, 'Текст');
		await expect(new RemoveCommentUseCase(repo).execute(comment.id, ANNA)).resolves.toEqual(
			{ comment: null },
		);
		expect(repo.comments.get(comment.id)).toMatchObject({ status: 'DELETED', body: '' });
	});

	it('с ответами остаётся заглушка, ответить на удалённый нельзя', async () => {
		const repo = setup();
		const root = await new CreateCommentUseCase(repo).execute('lesson', ANNA, 'Корень');
		await new ReplyToCommentUseCase(repo).execute(root.id, BORIS, 'Ответ');
		const result = await new RemoveCommentUseCase(repo).execute(root.id, ANNA);

		expect(result.comment).toMatchObject({ status: 'DELETED', body: null });
		await expect(
			new ReplyToCommentUseCase(repo).execute(root.id, BORIS, 'Ещё'),
		).rejects.toBeInstanceOf(CommentNotReplyableException);
	});

	it('модерация: админ скрывает и возвращает, текст сохраняется', async () => {
		const repo = setup();
		const comment = await new CreateCommentUseCase(repo).execute('lesson', ANNA, 'Спам?');

		await expect(
			new RemoveCommentUseCase(repo).execute(comment.id, BORIS),
		).rejects.toBeInstanceOf(CommentActionForbiddenException);

		const hidden = await new RemoveCommentUseCase(repo).execute(comment.id, ADMIN);
		expect(hidden.comment).toMatchObject({ status: 'HIDDEN', body: 'Спам?' });
		await expect(
			new GetCommentThreadUseCase(repo).execute(comment.id, ANNA),
		).rejects.toBeInstanceOf(CommentNotFoundException);

		await expect(
			new RestoreCommentUseCase(repo).execute(comment.id, ANNA),
		).rejects.toBeInstanceOf(CommentNotFoundException);
		await expect(
			new RestoreCommentUseCase(repo).execute(comment.id, ADMIN),
		).resolves.toMatchObject({ status: 'PUBLISHED' });
	});

	it('лайк комментария: только опубликованному, снять можно всегда', async () => {
		const repo = setup();
		const comment = await new CreateCommentUseCase(repo).execute('lesson', ANNA, 'Текст');
		const like = new SetCommentLikeUseCase(repo);

		await expect(like.execute(comment.id, BORIS, true)).resolves.toEqual({
			likesCount: 1,
			likedByMe: true,
		});
		await new RemoveCommentUseCase(repo).execute(comment.id, ADMIN);
		await expect(like.execute(comment.id, ADMIN, true)).rejects.toBeInstanceOf(
			CommentNotLikeableException,
		);
		await expect(like.execute(comment.id, ADMIN, false)).resolves.toMatchObject({
			likedByMe: false,
		});
	});

	it('права в ленте совпадают с правилами use case', () => {
		const own = { authorId: ANNA.id, status: 'PUBLISHED' as const };
		expect(commentPermissions(own, ANNA)).toEqual({
			canReply: true,
			canEdit: true,
			canDelete: true,
			canRestore: false,
		});
		expect(commentPermissions({ ...own, status: 'HIDDEN' }, ADMIN)).toMatchObject({
			canReply: false,
			canRestore: true,
		});
		expect(
			isCommentListed({ status: 'DELETED', repliesCount: 0, parentId: null }, ADMIN),
		).toBe(false);
	});
});

describe('уведомления', () => {
	it('список, отметка одного и всех', async () => {
		const repo = setup();
		const root = await new CreateCommentUseCase(repo).execute('lesson', ANNA, 'Вопрос');
		const reply = new ReplyToCommentUseCase(repo);
		await reply.execute(root.id, BORIS, 'Первый');
		await reply.execute(root.id, ADMIN, 'Второй');

		const list = await new ListNotificationsUseCase(repo).execute(ANNA);
		expect(list.items.map((item) => item.comment.excerpt)).toEqual(['Второй', 'Первый']);
		expect(list.items[0]?.lesson).toMatchObject({ number: 28, title: 'linkedSignal' });

		const mark = new MarkNotificationsReadUseCase(repo, () => NOW);
		await expect(mark.execute(ANNA, list.items[0]?.id ?? null)).resolves.toEqual({
			unreadCount: 1,
		});
		await expect(mark.execute(BORIS, null)).resolves.toEqual({ unreadCount: 0 });
		await expect(mark.execute(ANNA, null)).resolves.toEqual({ unreadCount: 0 });
	});
});
