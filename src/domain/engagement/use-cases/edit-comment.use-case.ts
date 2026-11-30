import type { CommentView, EngagementActor } from '../entities/engagement.entity';
import type { IEngagementRepository } from '../repositories/engagement.repository.interface';
import { assertCanEditComment, validateCommentBody } from '../utils/comment-policy';
import { loadVisibleComment, reloadCommentView } from './comment-access';

/** Правка своего опубликованного комментария; editedAt — пометка «изменено» */
export class EditCommentUseCase {
	public constructor(
		private readonly repository: IEngagementRepository,
		private readonly now: () => Date = () => new Date(),
	) {}

	public async execute(
		commentId: string,
		actor: EngagementActor,
		rawBody: string,
	): Promise<CommentView> {
		const body = validateCommentBody(rawBody);
		const { comment } = await loadVisibleComment(this.repository, commentId, actor);
		assertCanEditComment(actor, comment);
		// Тот же текст — не правка: пометка «изменено» не появляется
		if (body !== comment.body) {
			await this.repository.updateCommentBody(commentId, body, this.now());
		}
		return reloadCommentView(this.repository, commentId, actor);
	}
}
