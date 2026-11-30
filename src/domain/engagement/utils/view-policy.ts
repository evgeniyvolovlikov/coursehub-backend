import type { EngagementActor } from '../entities/engagement.entity';

/**
 * Когда засчитывать просмотр. Счётчик показывает реальных пользователей: только вошедшие,
 * каждый — один раз на объект, без администраторов (они смотрят контент по работе).
 *
 * Видеоурок — после min(30 с, 25% длительности) реального воспроизведения: «что наступит
 * раньше». Короткий урок в 60 с засчитывается через 15 с, длинный — через 30 с.
 * Статья — сразу при открытии.
 */
export const LESSON_VIEW_RULE = {
	MAX_REQUIRED_SECONDS: 30,
	MIN_SHARE: 0.25,
} as const;

/** Вошедший не-админ: его действия попадают в счётчики */
export function countsTowardsEngagement(
	actor: EngagementActor | null,
): actor is EngagementActor {
	return actor !== null && actor.role !== 'ADMIN';
}

/**
 * Сколько секунд нужно посмотреть. Длительность неизвестна (0 — урок без видео
 * или ещё не размечен) — полные 30 с: нельзя засчитать просмотр «за мгновение».
 */
export function requiredWatchSeconds(durationSeconds: number): number {
	if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
		return LESSON_VIEW_RULE.MAX_REQUIRED_SECONDS;
	}
	return Math.min(
		LESSON_VIEW_RULE.MAX_REQUIRED_SECONDS,
		Math.ceil(durationSeconds * LESSON_VIEW_RULE.MIN_SHARE),
	);
}

/** Плеер не может сообщить длительность больше суток: защита от мусора в запросе */
export const MAX_REPORTED_DURATION_SECONDS = 24 * 60 * 60;

/**
 * Длительность для порога. В БД она бывает 0: seed создаёт уроки без видео, а админ не
 * обязан размечать длительность вручную. Тогда берём длительность из плеера (метаданные
 * видеофайла): без неё 6-секундный ролик требовал бы 30 с и никогда не засчитывался.
 * Размеченная в БД длительность важнее присланной клиентом.
 */
export function effectiveLessonDuration(
	storedSeconds: number,
	reportedSeconds: number | null,
): number {
	if (Number.isFinite(storedSeconds) && storedSeconds > 0) return storedSeconds;
	if (
		reportedSeconds !== null &&
		Number.isFinite(reportedSeconds) &&
		reportedSeconds > 0 &&
		reportedSeconds <= MAX_REPORTED_DURATION_SECONDS
	) {
		return reportedSeconds;
	}
	return 0;
}

/**
 * Достаточно ли просмотрено. watchedSeconds присылает плеер (сумма реально проигранных
 * отрезков, без перемотки); значение больше длительности урока (+ запас на округление)
 * — подделка или ошибка клиента, такой просмотр не засчитывается.
 */
export function isLessonViewQualified(
	watchedSeconds: number,
	durationSeconds: number,
): boolean {
	if (!Number.isFinite(watchedSeconds) || watchedSeconds < 0) return false;
	const toleranceSeconds = 5;
	if (durationSeconds > 0 && watchedSeconds > durationSeconds + toleranceSeconds)
		return false;
	return watchedSeconds >= requiredWatchSeconds(durationSeconds);
}
