/**
 * Правила «продолжить с места» — те же, что у плеера (resume-position.ts фронтенда),
 * чтобы локальная и серверная позиция вели себя одинаково.
 */
export const PLAYBACK_RULE = {
	/** Меньше — нечего продолжать, начинаем сначала */
	MIN_RESUME_SECONDS: 5,
	/** Ближе к концу — урок досмотрен */
	END_MARGIN_SECONDS: 15,
	/** Сутки: дольше видеоурока не бывает — та же граница, что CHECK в БД */
	MAX_SECONDS: 24 * 60 * 60,
} as const;

/** Длительность из БД, если размечена, иначе из метаданных видео */
export function effectivePlaybackDuration(
	storedSeconds: number,
	reportedSeconds: number | null,
): number | null {
	if (storedSeconds > 0) return storedSeconds;
	if (reportedSeconds !== null && Number.isFinite(reportedSeconds) && reportedSeconds > 0) {
		return Math.round(reportedSeconds);
	}
	return null;
}

/** Целые секунды в пределах ролика: позиция за концом — это конец */
export function clampPosition(positionSeconds: number, durationSeconds: number | null): number {
	const upper = durationSeconds ?? PLAYBACK_RULE.MAX_SECONDS;
	const safe = Number.isFinite(positionSeconds) ? positionSeconds : 0;
	return Math.floor(Math.min(Math.max(safe, 0), upper));
}

export function isWatchedToEnd(
	positionSeconds: number,
	durationSeconds: number | null,
): boolean {
	return (
		durationSeconds !== null &&
		durationSeconds > 0 &&
		positionSeconds > durationSeconds - PLAYBACK_RULE.END_MARGIN_SECONDS
	);
}

/** С какой секунды продолжить; null — сначала (не начат или досмотрен) */
export function resumeSecondsFor(
	positionSeconds: number,
	durationSeconds: number | null,
): number | null {
	if (positionSeconds < PLAYBACK_RULE.MIN_RESUME_SECONDS) return null;
	if (isWatchedToEnd(positionSeconds, durationSeconds)) return null;
	return Math.floor(positionSeconds);
}
