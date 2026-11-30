import type { CommentLikeSummary, EngagementActor } from '../entities/engagement.entity';
import { CommentNotLikeableException } from '../exceptions/engagement.exceptions';
import type { IEngagementRepository } from '../repositories/engagement.repository.interface';
import { loadVisibleComment, reloadCommentView } from './comment-access';

/**
 * Лайк комментария (PUT / DELETE), идемпотентно. Поставить можно только опубликованному;
 * снять — всегда, чтобы лайк не «застрял» на скрытом комментарии.
 */
export class SetCommentLikeUseCase {
	public constructor(private readonly repository: IEngagementRepository) {}

	public async execute(
		commentId: string,
		actor: EngagementActor,
		liked: boolean,
	): Promise<CommentLikeSummary> {
		const { comment } = await loadVisibleComment(this.repository, commentId, actor);
		if (liked && comment.status !== 'PUBLISHED') throw new CommentNotLikeableException();
		await this.repository.setCommentLike(commentId, actor.id, liked);
		const view = await reloadCommentView(this.repository, commentId, actor);
		return { likesCount: view.likesCount, likedByMe: view.likedByMe };
	}
}
