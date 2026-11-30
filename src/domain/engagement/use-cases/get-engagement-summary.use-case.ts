import type {
	EngagementActor,
	EngagementSummary,
	EngagementTarget,
} from '../entities/engagement.entity';
import type { IEngagementRepository } from '../repositories/engagement.repository.interface';
import { assertTargetVisible } from './engagement-target';

/** Счётчики под видео/статьёй: публично; у вошедшего — ещё и «я лайкнул / смотрел» */
export class GetEngagementSummaryUseCase {
	public constructor(private readonly repository: IEngagementRepository) {}

	public async execute(
		target: EngagementTarget,
		targetId: string,
		actor: EngagementActor | null,
	): Promise<EngagementSummary> {
		await assertTargetVisible(this.repository, target, targetId, actor);
		return this.repository.getSummary(target, targetId, actor?.id ?? null);
	}
}
