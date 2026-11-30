import type { EngagementActor, EngagementSummary } from '../entities/engagement.entity';
import {
	EngagementTargetNotFoundException,
	LessonViewNotQualifiedException,
} from '../exceptions/engagement.exceptions';
import type { IEngagementRepository } from '../repositories/engagement.repository.interface';
import {
	countsTowardsEngagement,
	effectiveLessonDuration,
	isLessonViewQualified,
	requiredWatchSeconds,
} from '../utils/view-policy';

/** Что прислал плеер: сумма реально проигранных отрезков и длительность из метаданных видео */
export interface LessonWatchReport {
	watchedSeconds: number;
	/** null — плеер ещё не знает длительность */
	durationSeconds: number | null;
}

/**
 * Засчитать просмотр видеоурока (PUT …/view). Плеер шлёт запрос, когда набрал порог
 * min(30 с, 25% длительности); сервер проверяет порог сам — клиенту не доверяем.
 *
 * Админ получает 200 со счётчиками, но просмотр не пишется: администраторы исключены
 * из статистики. Повторный просмотр идемпотентен (один пользователь — один просмотр).
 */
export class RecordLessonViewUseCase {
	public constructor(private readonly repository: IEngagementRepository) {}

	public async execute(
		lessonId: string,
		actor: EngagementActor,
		report: LessonWatchReport,
	): Promise<EngagementSummary> {
		const lesson = await this.repository.findLessonTarget(lessonId);
		const isAdmin = actor.role === 'ADMIN';
		if (!lesson || !(isAdmin || lesson.isCoursePublished)) {
			throw new EngagementTargetNotFoundException('LESSON', lessonId);
		}

		if (countsTowardsEngagement(actor)) {
			const duration = effectiveLessonDuration(
				lesson.durationSeconds,
				report.durationSeconds,
			);
			if (!isLessonViewQualified(report.watchedSeconds, duration)) {
				throw new LessonViewNotQualifiedException(
					report.watchedSeconds,
					requiredWatchSeconds(duration),
				);
			}
			await this.repository.recordView('LESSON', lessonId, actor.id);
		}

		return this.repository.getSummary('LESSON', lessonId, actor.id);
	}
}
