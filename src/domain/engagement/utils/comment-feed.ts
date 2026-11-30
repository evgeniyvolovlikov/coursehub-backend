import {
	clampPageSize as clampFeedPageSize,
	decodeFeedCursor,
	encodeFeedCursor,
	toPage,
} from '@domain/shared/pagination/feed-cursor';

import type {
	CommentCursor,
	CommentPermissions,
	CommentRecord,
	CommentThreadRecord,
	CommentThreadView,
	CommentView,
	EngagementActor,
	LessonCommentEntity,
} from '../entities/engagement.entity';
import { InvalidCommentCursorException } from '../exceptions/engagement.exceptions';
import {
	assertCanEditComment,
	assertCanRestoreComment,
	resolveRemovalStatus,
	visibleCommentBody,
} from './comment-policy';

/**
 * Лента комментариев урока: размеры страниц, курсоры и представление для клиента.
 * Корни — новые сверху, ответы в ветке — по порядку (как в переписке).
 */
export const COMMENT_FEED = {
	/** Корней на страницу по умолчанию и максимум, который можно запросить */
	ROOTS_PER_PAGE: 20,
	MAX_PER_PAGE: 50,
	/** Ответов, которые приходят вместе с корнем; остальные — по «Ещё ответы» */
	REPLIES_PREVIEW: 3,
	REPLIES_PER_PAGE: 20,
} as const;

/** Запрошенный размер страницы в допустимых пределах */
export function clampPageSize(requested: number | undefined, fallback: number): number {
	return clampFeedPageSize(requested, fallback, COMMENT_FEED.MAX_PER_PAGE);
}

// ─── Курсор: общий для лент (domain/shared/pagination) ───────────────────

export { toPage };

export function encodeCommentCursor(
	comment: Pick<LessonCommentEntity, 'createdAt' | 'id'>,
): string {
	return encodeFeedCursor(comment);
}

/** null — с начала ленты; мусор — InvalidCommentCursorException (400) */
export function decodeCommentCursor(raw: string | undefined): CommentCursor | null {
	return decodeFeedCursor(raw, () => new InvalidCommentCursorException());
}

// ─── Представление ───────────────────────────────────────────────────────

const allowed = (check: () => unknown): boolean => {
	try {
		check();
		return true;
	} catch {
		return false;
	}
};

/** Кнопки клиента — из тех же правил, что проверяют use-case'ы: расхождения быть не может */
export function commentPermissions(
	comment: Pick<LessonCommentEntity, 'authorId' | 'status'>,
	viewer: EngagementActor | null,
): CommentPermissions {
	if (viewer === null) {
		return { canReply: false, canEdit: false, canDelete: false, canRestore: false };
	}
	return {
		canReply: comment.status === 'PUBLISHED',
		canEdit: allowed(() => assertCanEditComment(viewer, comment)),
		canDelete: allowed(() => resolveRemovalStatus(viewer, comment)),
		canRestore: allowed(() => assertCanRestoreComment(viewer, comment)),
	};
}

export function toCommentView(
	record: CommentRecord,
	viewer: EngagementActor | null,
): CommentView {
	const { comment } = record;
	const isPublished = comment.status === 'PUBLISHED';
	return {
		id: comment.id,
		lessonId: comment.lessonId,
		parentId: comment.parentId,
		replyTo: record.replyTo
			? { id: record.replyTo.id, username: record.replyTo.author?.username ?? null }
			: null,
		// У заглушки не показываем, кто писал: автор удалил комментарий сам
		author: isPublished || viewer?.role === 'ADMIN' ? record.author : null,
		body: visibleCommentBody(comment, viewer),
		status: comment.status,
		likesCount: comment.likesCount,
		likedByMe: record.likedByMe,
		repliesCount: comment.repliesCount,
		editedAt: comment.editedAt,
		createdAt: comment.createdAt,
		permissions: commentPermissions(comment, viewer),
	};
}

export function toCommentThreadView(
	thread: CommentThreadRecord,
	viewer: EngagementActor | null,
): CommentThreadView {
	const page = toPage(thread.replies, COMMENT_FEED.REPLIES_PREVIEW, (reply) =>
		encodeCommentCursor(reply.comment),
	);
	return {
		...toCommentView(thread.root, viewer),
		replies: page.items.map((reply) => toCommentView(reply, viewer)),
		repliesCursor: page.nextCursor,
	};
}
