import type {
	CommentStatus,
	EngagementActor,
	LessonCommentEntity,
	ReplyPlacement,
} from '../entities/engagement.entity';
import {
	CommentActionForbiddenException,
	CommentNotReplyableException,
	InvalidCommentBodyException,
} from '../exceptions/engagement.exceptions';

/** Совпадает с CHECK lesson_comments_body_check в миграции */
export const COMMENT_BODY_MAX_LENGTH = 2000;

/** Больше двух пустых строк подряд не нужно: схлопываем, чтобы не растягивали ленту */
const MAX_BLANK_LINES = 2;

/**
 * Комментарий — простой текст (без HTML и Markdown): фронтенд выводит его интерполяцией,
 * поэтому XSS невозможен и без санитайзера. Здесь только нормализация: \r\n → \n,
 * управляющие символы убираются, пробелы по краям обрезаются.
 */
export function normalizeCommentBody(raw: string): string {
	return (
		raw
			.replace(/\r\n?/g, '\n')
			// eslint-disable-next-line no-control-regex -- намеренно вычищаем управляющие символы
			.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
			.replace(/[ \t]+$/gm, '')
			.replace(
				new RegExp(`\\n{${MAX_BLANK_LINES + 2},}`, 'g'),
				'\n'.repeat(MAX_BLANK_LINES + 1),
			)
			.trim()
	);
}

/** Нормализованный текст или InvalidCommentBodyException (400 со списком причин) */
export function validateCommentBody(raw: string): string {
	const body = normalizeCommentBody(raw);
	const problems: string[] = [];
	if (body.length === 0) problems.push('Комментарий не может быть пустым.');
	if (body.length > COMMENT_BODY_MAX_LENGTH) {
		problems.push(
			`Комментарий длиннее ${COMMENT_BODY_MAX_LENGTH} символов (сейчас ${body.length}).`,
		);
	}
	if (problems.length > 0) throw new InvalidCommentBodyException(problems);
	return body;
}

/**
 * Куда встанет ответ. Один уровень вложенности, как на YouTube: ответ на корень и ответ
 * на ответ попадают в ветку корня; replyToId — тот, кому отвечали (упоминание и уведомление).
 */
export function resolveReplyPlacement(
	target: Pick<LessonCommentEntity, 'id' | 'parentId' | 'authorId' | 'status'>,
	replierId: string,
): ReplyPlacement {
	if (target.status !== 'PUBLISHED') throw new CommentNotReplyableException();
	return {
		parentId: target.parentId ?? target.id,
		replyToId: target.id,
		notifyUserId:
			target.authorId !== null && target.authorId !== replierId ? target.authorId : null,
	};
}

const isAuthor = (
	actor: EngagementActor,
	comment: Pick<LessonCommentEntity, 'authorId'>,
): boolean => comment.authorId !== null && comment.authorId === actor.id;

/** Править может только автор и только опубликованный комментарий */
export function assertCanEditComment(
	actor: EngagementActor,
	comment: Pick<LessonCommentEntity, 'authorId' | 'status'>,
): void {
	if (!isAuthor(actor, comment) || comment.status !== 'PUBLISHED') {
		throw new CommentActionForbiddenException('изменить');
	}
}

/**
 * Удаление автором → DELETED, скрытие админом → HIDDEN. Админ, удаляющий собственный
 * комментарий, удаляет его как автор. Вернуть скрытый может только админ (→ PUBLISHED).
 */
export function resolveRemovalStatus(
	actor: EngagementActor,
	comment: Pick<LessonCommentEntity, 'authorId' | 'status'>,
): Exclude<CommentStatus, 'PUBLISHED'> {
	if (comment.status !== 'PUBLISHED') throw new CommentActionForbiddenException('удалить');
	if (isAuthor(actor, comment)) return 'DELETED';
	if (actor.role === 'ADMIN') return 'HIDDEN';
	throw new CommentActionForbiddenException('удалить');
}

export function assertCanRestoreComment(
	actor: EngagementActor,
	comment: Pick<LessonCommentEntity, 'status'>,
): void {
	if (actor.role !== 'ADMIN' || comment.status !== 'HIDDEN') {
		throw new CommentActionForbiddenException('восстановить');
	}
}

/** Что показать вместо текста. Админ видит текст скрытого комментария для модерации */
export function visibleCommentBody(
	comment: Pick<LessonCommentEntity, 'body' | 'status'>,
	viewer: EngagementActor | null,
): string | null {
	if (comment.status === 'PUBLISHED') return comment.body;
	if (comment.status === 'HIDDEN' && viewer?.role === 'ADMIN') return comment.body;
	return null;
}

/**
 * Удалённый или скрытый комментарий без ответов из ленты убирается; с ответами — остаётся
 * заглушкой «Комментарий удалён», чтобы ветка не потеряла контекст.
 */
export function isCommentListed(
	comment: Pick<LessonCommentEntity, 'status' | 'repliesCount' | 'parentId'>,
	viewer: EngagementActor | null,
): boolean {
	if (comment.status === 'PUBLISHED') return true;
	if (comment.status === 'HIDDEN' && viewer?.role === 'ADMIN') return true;
	return comment.parentId === null && comment.repliesCount > 0;
}

/**
 * Что записать при удалении/скрытии. Автор удаляет — текст стирается (его воля и данные);
 * админ скрывает — текст сохраняется для модерации и возможного восстановления.
 */
export function removalUpdate(status: Exclude<CommentStatus, 'PUBLISHED'>): {
	status: Exclude<CommentStatus, 'PUBLISHED'>;
	body?: string;
} {
	return status === 'DELETED' ? { status, body: '' } : { status };
}
