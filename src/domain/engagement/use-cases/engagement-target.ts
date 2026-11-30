import type { EngagementActor, EngagementTarget } from '../entities/engagement.entity';
import { EngagementTargetNotFoundException } from '../exceptions/engagement.exceptions';
import type { IEngagementRepository } from '../repositories/engagement.repository.interface';

/**
 * Объект вовлечённости должен быть виден пользователю: урок — опубликованного курса,
 * статья — опубликованная. Админ видит всё. Иначе 404, без подсказки, что объект есть.
 */
export async function assertTargetVisible(
	repository: IEngagementRepository,
	target: EngagementTarget,
	targetId: string,
	actor: EngagementActor | null,
): Promise<void> {
	const isAdmin = actor?.role === 'ADMIN';
	const visible =
		target === 'LESSON'
			? await repository
					.findLessonTarget(targetId)
					.then((t) => !!t && (isAdmin || t.isCoursePublished))
			: await repository
					.findArticleTarget(targetId)
					.then((t) => !!t && (isAdmin || t.isPublished));
	if (!visible) throw new EngagementTargetNotFoundException(target, targetId);
}
