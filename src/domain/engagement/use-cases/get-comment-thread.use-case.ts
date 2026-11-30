import type {
	CommentCursor,
	CommentRecord,
	CommentThreadView,
	EngagementActor,
} from '../entities/engagement.entity';
import { CommentNotFoundException } from '../exceptions/engagement.exceptions';
import type { IEngagementRepository } from '../repositories/engagement.repository.interface';
import {
	COMMENT_FEED,
	encodeCommentCursor,
	toCommentThreadView,
	toCommentView,
} from '../utils/comment-feed';
import { loadVisibleComment } from './comment-access';

/** Больше ответов до нужного не догружаем: такой длинной ветки в курсе не ожидается */
const MAX_THREAD_PAGES = 10;

/**
 * Ветка комментария целиком до него самого: переход из уведомления. Ответ может быть
 * глубоко в ветке или в корне, которого нет на первой странице ленты, — клиент получает
 * корень и ответы до нужного включительно и показывает их без листания.
 */
export class GetCommentThreadUseCase {
	public constructor(private readonly repository: IEngagementRepository) {}

	public async execute(
		commentId: string,
		actor: EngagementActor | null,
	): Promise<CommentThreadView> {
		const target = await loadVisibleComment(this.repository, commentId, actor);
		const rootId = target.comment.parentId ?? target.comment.id;
		const root =
			rootId === target.comment.id
				? target
				: await this.repository.findComment(rootId, actor?.id ?? null);
		if (!root) throw new CommentNotFoundException(rootId);

		// Корень — как в ленте: первые ответы и курсор на остальные
		if (rootId === target.comment.id) {
			const replies = await this.repository.listReplies({
				parentId: rootId,
				cursor: null,
				take: COMMENT_FEED.REPLIES_PREVIEW + 1,
				includeHidden: actor?.role === 'ADMIN',
				viewerId: actor?.id ?? null,
			});
			return toCommentThreadView({ root, replies }, actor);
		}

		// Ответ — догружаем ветку страницами, пока не дойдём до него
		const replies: CommentRecord[] = [];
		let cursor: CommentCursor | null = null;
		let more = true;
		for (let page = 0; page < MAX_THREAD_PAGES && more; page += 1) {
			const batch = await this.repository.listReplies({
				parentId: rootId,
				cursor,
				take: COMMENT_FEED.REPLIES_PER_PAGE + 1,
				includeHidden: actor?.role === 'ADMIN',
				viewerId: actor?.id ?? null,
			});
			more = batch.length > COMMENT_FEED.REPLIES_PER_PAGE;
			const shown = batch.slice(0, COMMENT_FEED.REPLIES_PER_PAGE);
			replies.push(...shown);
			const last = shown.at(-1);
			if (shown.some((reply) => reply.comment.id === commentId) || !last) break;
			cursor = { createdAt: last.comment.createdAt, id: last.comment.id };
		}

		const lastShown = replies.at(-1);
		return {
			...toCommentView(root, actor),
			replies: replies.map((reply) => toCommentView(reply, actor)),
			repliesCursor: more && lastShown ? encodeCommentCursor(lastShown.comment) : null,
		};
	}
}
