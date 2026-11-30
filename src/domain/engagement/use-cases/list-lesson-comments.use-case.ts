import type {
	CommentPage,
	CommentThreadView,
	EngagementActor,
} from '../entities/engagement.entity';
import type { IEngagementRepository } from '../repositories/engagement.repository.interface';
import {
	COMMENT_FEED,
	clampPageSize,
	decodeCommentCursor,
	encodeCommentCursor,
	toCommentThreadView,
	toPage,
} from '../utils/comment-feed';
import { assertTargetVisible } from './engagement-target';

export interface CommentPageRequest {
	cursor?: string;
	limit?: number;
}

/**
 * Лента урока: корни новые сверху, к каждому — первые ответы. Читать могут все, включая
 * гостей; админ видит и скрытые комментарии (с текстом — для модерации).
 */
export class ListLessonCommentsUseCase {
	public constructor(private readonly repository: IEngagementRepository) {}

	public async execute(
		lessonId: string,
		actor: EngagementActor | null,
		request: CommentPageRequest = {},
	): Promise<CommentPage<CommentThreadView>> {
		await assertTargetVisible(this.repository, 'LESSON', lessonId, actor);
		const take = clampPageSize(request.limit, COMMENT_FEED.ROOTS_PER_PAGE);

		const threads = await this.repository.listRootComments({
			lessonId,
			cursor: decodeCommentCursor(request.cursor),
			take: take + 1,
			includeHidden: actor?.role === 'ADMIN',
			viewerId: actor?.id ?? null,
			repliesTake: COMMENT_FEED.REPLIES_PREVIEW + 1,
		});

		const page = toPage(threads, take, (thread) =>
			encodeCommentCursor(thread.root.comment),
		);
		return {
			items: page.items.map((thread) => toCommentThreadView(thread, actor)),
			nextCursor: page.nextCursor,
		};
	}
}
