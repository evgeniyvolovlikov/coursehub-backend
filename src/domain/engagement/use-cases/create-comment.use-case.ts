import type { CommentView, EngagementActor } from '../entities/engagement.entity';
import type { IEngagementRepository } from '../repositories/engagement.repository.interface';
import { validateCommentBody } from '../utils/comment-policy';
import { reloadCommentView } from './comment-access';
import { assertTargetVisible } from './engagement-target';

/** Новый комментарий верхнего уровня под уроком; писать могут только вошедшие */
export class CreateCommentUseCase {
	public constructor(private readonly repository: IEngagementRepository) {}

	public async execute(
		lessonId: string,
		actor: EngagementActor,
		rawBody: string,
	): Promise<CommentView> {
		const body = validateCommentBody(rawBody);
		await assertTargetVisible(this.repository, 'LESSON', lessonId, actor);
		const id = await this.repository.createComment(
			{ lessonId, authorId: actor.id, parentId: null, replyToId: null, body },
			null,
		);
		return reloadCommentView(this.repository, id, actor);
	}
}
