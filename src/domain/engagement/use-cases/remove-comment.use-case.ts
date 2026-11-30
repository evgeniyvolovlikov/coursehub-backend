import type { CommentView, EngagementActor } from '../entities/engagement.entity';
import type { IEngagementRepository } from '../repositories/engagement.repository.interface';
import { isCommentListed, removalUpdate, resolveRemovalStatus } from '../utils/comment-policy';
import { loadVisibleComment, reloadCommentView } from './comment-access';

export interface RemoveCommentResult {
	/** Как теперь выглядит комментарий в ленте; null — исчез из неё (не было ответов) */
	comment: CommentView | null;
}

/**
 * Автор удаляет свой комментарий (текст стирается), админ скрывает чужой (текст сохраняется
 * для модерации). С ответами комментарий остаётся заглушкой, без них — пропадает из ленты.
 */
export class RemoveCommentUseCase {
	public constructor(private readonly repository: IEngagementRepository) {}

	public async execute(
		commentId: string,
		actor: EngagementActor,
	): Promise<RemoveCommentResult> {
		const { comment } = await loadVisibleComment(this.repository, commentId, actor);
		const status = resolveRemovalStatus(actor, comment);
		await this.repository.updateCommentStatus(commentId, removalUpdate(status));

		const view = await reloadCommentView(this.repository, commentId, actor);
		const listed = isCommentListed(
			{ status: view.status, repliesCount: view.repliesCount, parentId: view.parentId },
			actor,
		);
		return { comment: listed ? view : null };
	}
}
