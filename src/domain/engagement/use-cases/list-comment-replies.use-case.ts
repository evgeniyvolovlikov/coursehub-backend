import type { CommentPage, CommentView, EngagementActor } from '../entities/engagement.entity';
import type { IEngagementRepository } from '../repositories/engagement.repository.interface';
import {
	COMMENT_FEED,
	clampPageSize,
	decodeCommentCursor,
	encodeCommentCursor,
	toCommentView,
	toPage,
} from '../utils/comment-feed';
import { loadVisibleComment } from './comment-access';
import type { CommentPageRequest } from './list-lesson-comments.use-case';

/** «Ещё ответы»: продолжение ветки после курсора (repliesCursor из ленты) */
export class ListCommentRepliesUseCase {
	public constructor(private readonly repository: IEngagementRepository) {}

	public async execute(
		commentId: string,
		actor: EngagementActor | null,
		request: CommentPageRequest = {},
	): Promise<CommentPage<CommentView>> {
		const { comment } = await loadVisibleComment(this.repository, commentId, actor);
		// Ветка всегда у корня: для ответа показываем ветку его корня
		const parentId = comment.parentId ?? comment.id;
		const take = clampPageSize(request.limit, COMMENT_FEED.REPLIES_PER_PAGE);

		const replies = await this.repository.listReplies({
			parentId,
			cursor: decodeCommentCursor(request.cursor),
			take: take + 1,
			includeHidden: actor?.role === 'ADMIN',
			viewerId: actor?.id ?? null,
		});

		const page = toPage(replies, take, (reply) => encodeCommentCursor(reply.comment));
		return {
			items: page.items.map((reply) => toCommentView(reply, actor)),
			nextCursor: page.nextCursor,
		};
	}
}
