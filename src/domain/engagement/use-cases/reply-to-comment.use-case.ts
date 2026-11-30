import type { CommentView, EngagementActor } from '../entities/engagement.entity';
import type { IEngagementRepository } from '../repositories/engagement.repository.interface';
import { resolveReplyPlacement, validateCommentBody } from '../utils/comment-policy';
import { loadVisibleComment, reloadCommentView } from './comment-access';

/**
 * Ответ на комментарий или на ответ: всегда в ветку корня (один уровень вложенности),
 * replyTo — кому ответили. Автору исходного комментария — уведомление (этап 10 его покажет);
 * себе уведомлений нет.
 */
export class ReplyToCommentUseCase {
	public constructor(private readonly repository: IEngagementRepository) {}

	public async execute(
		commentId: string,
		actor: EngagementActor,
		rawBody: string,
	): Promise<CommentView> {
		const body = validateCommentBody(rawBody);
		const { comment } = await loadVisibleComment(this.repository, commentId, actor);
		const placement = resolveReplyPlacement(comment, actor.id);

		const id = await this.repository.createComment(
			{
				lessonId: comment.lessonId,
				authorId: actor.id,
				parentId: placement.parentId,
				// Ответ на сам корень тоже хранит replyToId; «@имя» клиент показывает, только
				// когда replyTo — не корень ветки (replyTo.id !== parentId)
				replyToId: placement.replyToId,
				body,
			},
			placement.notifyUserId,
		);
		return reloadCommentView(this.repository, id, actor);
	}
}
