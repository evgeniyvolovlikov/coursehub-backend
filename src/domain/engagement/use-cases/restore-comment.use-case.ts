import type { CommentView, EngagementActor } from '../entities/engagement.entity';
import type { IEngagementRepository } from '../repositories/engagement.repository.interface';
import { assertCanRestoreComment } from '../utils/comment-policy';
import { loadVisibleComment, reloadCommentView } from './comment-access';

/** Админ возвращает скрытый комментарий в ленту; удалённый автором не восстанавливается */
export class RestoreCommentUseCase {
	public constructor(private readonly repository: IEngagementRepository) {}

	public async execute(commentId: string, actor: EngagementActor): Promise<CommentView> {
		const { comment } = await loadVisibleComment(this.repository, commentId, actor);
		assertCanRestoreComment(actor, comment);
		await this.repository.updateCommentStatus(commentId, { status: 'PUBLISHED' });
		return reloadCommentView(this.repository, commentId, actor);
	}
}
