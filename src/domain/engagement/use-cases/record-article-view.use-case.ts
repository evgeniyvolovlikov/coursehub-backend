import type { EngagementActor, EngagementSummary } from '../entities/engagement.entity';
import type { IEngagementRepository } from '../repositories/engagement.repository.interface';
import { countsTowardsEngagement } from '../utils/view-policy';
import { assertTargetVisible } from './engagement-target';

/**
 * Засчитать просмотр статьи (PUT …/view): сразу при открытии. Только вошедшие не-админы;
 * админу — 200 со счётчиками без записи. Повтор идемпотентен.
 */
export class RecordArticleViewUseCase {
	public constructor(private readonly repository: IEngagementRepository) {}

	public async execute(
		articleId: string,
		actor: EngagementActor,
	): Promise<EngagementSummary> {
		await assertTargetVisible(this.repository, 'ARTICLE', articleId, actor);
		if (countsTowardsEngagement(actor)) {
			await this.repository.recordView('ARTICLE', articleId, actor.id);
		}
		return this.repository.getSummary('ARTICLE', articleId, actor.id);
	}
}
