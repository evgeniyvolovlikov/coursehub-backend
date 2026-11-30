import type {
	CommentRecord,
	CommentView,
	EngagementActor,
} from '../entities/engagement.entity';
import { CommentNotFoundException } from '../exceptions/engagement.exceptions';
import type { IEngagementRepository } from '../repositories/engagement.repository.interface';
import { toCommentView } from '../utils/comment-feed';
import { isCommentListed } from '../utils/comment-policy';
import { assertTargetVisible } from './engagement-target';

/**
 * Комментарий, который видит пользователь: урок виден (курс опубликован или смотрит админ)
 * и комментарий есть в ленте. Удалённый ответ или скрытый для не-админа — 404, как будто
 * его нет: по id нельзя достать то, чего не видно в ленте.
 */
export async function loadVisibleComment(
	repository: IEngagementRepository,
	commentId: string,
	actor: EngagementActor | null,
): Promise<CommentRecord> {
	const record = await repository.findComment(commentId, actor?.id ?? null);
	if (!record || !isCommentListed(record.comment, actor)) {
		throw new CommentNotFoundException(commentId);
	}
	await assertTargetVisible(repository, 'LESSON', record.comment.lessonId, actor);
	return record;
}

/** Свежее представление после изменения: счётчики пересчитали триггеры */
export async function reloadCommentView(
	repository: IEngagementRepository,
	commentId: string,
	actor: EngagementActor,
): Promise<CommentView> {
	const record = await repository.findComment(commentId, actor.id);
	if (!record) throw new CommentNotFoundException(commentId);
	return toCommentView(record, actor);
}
