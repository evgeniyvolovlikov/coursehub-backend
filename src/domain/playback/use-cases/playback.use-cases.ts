import type {
	CourseResumeView,
	LessonPositionView,
	PlaybackActor,
	PlaybackLessonTarget,
	PlaybackReport,
} from '../entities/playback.entity';
import {
	PlaybackAccessDeniedException,
	PlaybackCourseNotFoundException,
	PlaybackLessonNotFoundException,
} from '../exceptions/playback.exceptions';
import type { IPlaybackRepository } from '../repositories/playback.repository.interface';
import {
	clampPosition,
	effectivePlaybackDuration,
	isWatchedToEnd,
	resumeSecondsFor,
} from '../utils/playback-policy';

/**
 * Урок, который пользователь может смотреть: курс опубликован (или смотрит админ),
 * урок бесплатный или курс куплен. Правила — те же, что у GET урока.
 */
async function loadPlayableLesson(
	repository: IPlaybackRepository,
	lessonId: string,
	actor: PlaybackActor,
): Promise<PlaybackLessonTarget> {
	const isAdmin = actor.role === 'ADMIN';
	const lesson = await repository.findLesson(lessonId);
	if (!lesson || !(lesson.isCoursePublished || isAdmin)) {
		throw new PlaybackLessonNotFoundException(lessonId);
	}
	if (!lesson.isFree && !isAdmin) {
		const hasAccess = await repository.hasCourseAccess(lesson.courseId, actor.id);
		if (!hasAccess) throw new PlaybackAccessDeniedException();
	}
	return lesson;
}

/** Сохранить позицию (плеер шлёт раз в ~15 с, на паузе и при уходе со страницы) */
export class SaveLessonPositionUseCase {
	public constructor(
		private readonly repository: IPlaybackRepository,
		private readonly now: () => Date = () => new Date(),
	) {}

	public async execute(
		lessonId: string,
		actor: PlaybackActor,
		report: PlaybackReport,
	): Promise<void> {
		const lesson = await loadPlayableLesson(this.repository, lessonId, actor);
		const durationSeconds = effectivePlaybackDuration(
			lesson.durationSeconds,
			report.durationSeconds,
		);
		await this.repository.savePosition({
			userId: actor.id,
			lessonId,
			positionSeconds: clampPosition(report.positionSeconds, durationSeconds),
			durationSeconds,
			updatedAt: this.now(),
		});
	}
}

/** Позиция урока для плеера: откуда продолжить */
export class GetLessonPositionUseCase {
	public constructor(private readonly repository: IPlaybackRepository) {}

	public async execute(lessonId: string, actor: PlaybackActor): Promise<LessonPositionView> {
		await loadPlayableLesson(this.repository, lessonId, actor);
		const position = await this.repository.findPosition(actor.id, lessonId);
		if (!position) {
			return {
				lessonId,
				positionSeconds: 0,
				durationSeconds: null,
				resumeSeconds: null,
				updatedAt: null,
			};
		}
		return {
			lessonId,
			positionSeconds: position.positionSeconds,
			durationSeconds: position.durationSeconds,
			resumeSeconds: resumeSecondsFor(position.positionSeconds, position.durationSeconds),
			updatedAt: position.updatedAt,
		};
	}
}

/**
 * «Продолжить курс»: последний открытый урок. Досмотрен — следующий по номеру с начала;
 * следующего нет — последний урок курса (COMPLETED_LAST).
 */
export class GetCourseResumeUseCase {
	public constructor(private readonly repository: IPlaybackRepository) {}

	public async execute(slug: string, actor: PlaybackActor): Promise<CourseResumeView> {
		const course = await this.repository.findCourseBySlug(slug);
		if (!course || !(course.isPublished || actor.role === 'ADMIN')) {
			throw new PlaybackCourseNotFoundException(slug);
		}

		const latest = await this.repository.findLatestInCourse(course.id, actor.id);
		if (!latest) {
			return { state: 'NOT_STARTED', lesson: null, resumeSeconds: null, updatedAt: null };
		}

		if (!isWatchedToEnd(latest.positionSeconds, latest.durationSeconds)) {
			return {
				state: 'IN_PROGRESS',
				lesson: latest.lesson,
				resumeSeconds: resumeSecondsFor(latest.positionSeconds, latest.durationSeconds),
				updatedAt: latest.updatedAt,
			};
		}

		const next = await this.repository.findNextLesson(
			course.id,
			latest.lesson.sequenceOrder,
		);
		return next
			? {
					state: 'NEXT_LESSON',
					lesson: next,
					resumeSeconds: null,
					updatedAt: latest.updatedAt,
				}
			: {
					state: 'COMPLETED_LAST',
					lesson: latest.lesson,
					resumeSeconds: null,
					updatedAt: latest.updatedAt,
				};
	}
}
