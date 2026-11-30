import type {
	EngagementActor,
	EngagementSummary,
	EngagementTarget,
} from '../entities/engagement.entity';
import type { IEngagementRepository } from '../repositories/engagement.repository.interface';
import { countsTowardsEngagement } from '../utils/view-policy';
import { assertTargetVisible } from './engagement-target';

/**
 * Поставить или снять лайк (PUT / DELETE): идемпотентно, двойной клик не даёт двух лайков.
 * Лайкать могут только вошедшие (гость получает 401 на уровне app). Админ из статистики
 * исключён целиком, как и в просмотрах: 200 со счётчиками, но лайк не пишется.
 * Лайки комментариев — отдельно (SetCommentLikeUseCase): там админ участвует в обсуждении.
 * Ответ — свежие счётчики: клиент показывает их вместо оптимистичного значения.
 */
export class SetLikeUseCase {
	public constructor(private readonly repository: IEngagementRepository) {}

	public async execute(
		target: EngagementTarget,
		targetId: string,
		actor: EngagementActor,
		liked: boolean,
	): Promise<EngagementSummary> {
		await assertTargetVisible(this.repository, target, targetId, actor);
		if (countsTowardsEngagement(actor)) {
			await this.repository.setLike(target, targetId, actor.id, liked);
		}
		return this.repository.getSummary(target, targetId, actor.id);
	}
}
