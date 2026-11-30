/**
 * «Продолжить с места» (этап 14): последняя позиция видео в каждом уроке и последний
 * открытый урок курса. Это личное удобство, а не статистика: позиция пишется и для
 * админа. Собственные минимальные типы: соседние домены напрямую не импортируются.
 */

export type PlaybackRole = 'USER' | 'ADMIN';

export interface PlaybackActor {
	id: string;
	role: PlaybackRole;
}

/** Урок как объект воспроизведения: виден, если курс опубликован; доступен — бесплатный или куплен */
export interface PlaybackLessonTarget {
	id: string;
	courseId: string;
	isFree: boolean;
	isCoursePublished: boolean;
	/** 0 — длительность не размечена */
	durationSeconds: number;
}

export interface PlaybackCourseTarget {
	id: string;
	isPublished: boolean;
}

export interface PlaybackLessonRef {
	id: string;
	title: string;
	/** Сквозной номер урока в курсе */
	sequenceOrder: number;
}

/** Строка lesson_playback_positions */
export interface PlaybackPosition {
	lessonId: string;
	/** Целые секунды от начала ролика */
	positionSeconds: number;
	/** Длительность, известная на момент сохранения; null — неизвестна */
	durationSeconds: number | null;
	updatedAt: Date;
}

export interface PlaybackPositionWithLesson extends PlaybackPosition {
	lesson: PlaybackLessonRef;
}

/** Что прислал плеер */
export interface PlaybackReport {
	positionSeconds: number;
	/** Длительность из метаданных видео; null — плеер её ещё не знает */
	durationSeconds: number | null;
}

/** Позиция урока для плеера */
export interface LessonPositionView {
	lessonId: string;
	positionSeconds: number;
	durationSeconds: number | null;
	/** С какой секунды продолжить; null — начать сначала (не начат или досмотрен) */
	resumeSeconds: number | null;
	/** null — урок ещё не открывали */
	updatedAt: Date | null;
}

/**
 * Куда вести «Продолжить»:
 *  - IN_PROGRESS — недосмотренный урок, с секунды resumeSeconds;
 *  - NEXT_LESSON — последний урок досмотрен, следующий — с начала;
 *  - COMPLETED_LAST — досмотрен последний урок курса;
 *  - NOT_STARTED — ни одного урока ещё не открывали (lesson = null).
 */
export type CourseResumeState =
	'IN_PROGRESS' | 'NEXT_LESSON' | 'COMPLETED_LAST' | 'NOT_STARTED';

export interface CourseResumeView {
	state: CourseResumeState;
	lesson: PlaybackLessonRef | null;
	resumeSeconds: number | null;
	updatedAt: Date | null;
}
