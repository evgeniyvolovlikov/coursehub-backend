import type {
	PlaybackCourseTarget,
	PlaybackLessonRef,
	PlaybackLessonTarget,
	PlaybackPosition,
	PlaybackPositionWithLesson,
} from '../entities/playback.entity';

export interface SavePlaybackPosition {
	userId: string;
	lessonId: string;
	positionSeconds: number;
	durationSeconds: number | null;
	updatedAt: Date;
}

export interface IPlaybackRepository {
	findLesson(lessonId: string): Promise<PlaybackLessonTarget | null>;
	findCourseBySlug(slug: string): Promise<PlaybackCourseTarget | null>;
	hasCourseAccess(courseId: string, userId: string): Promise<boolean>;
	findPosition(userId: string, lessonId: string): Promise<PlaybackPosition | null>;
	/** upsert по (userId, lessonId) */
	savePosition(data: SavePlaybackPosition): Promise<void>;
	/** Самая свежая позиция пользователя в уроках курса */
	findLatestInCourse(
		courseId: string,
		userId: string,
	): Promise<PlaybackPositionWithLesson | null>;
	/** Урок курса, следующий по сквозному номеру */
	findNextLesson(
		courseId: string,
		afterSequenceOrder: number,
	): Promise<PlaybackLessonRef | null>;
}
