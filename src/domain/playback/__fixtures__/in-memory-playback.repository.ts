import type {
	PlaybackCourseTarget,
	PlaybackLessonRef,
	PlaybackLessonTarget,
	PlaybackPosition,
	PlaybackPositionWithLesson,
} from '../entities/playback.entity';
import type {
	IPlaybackRepository,
	SavePlaybackPosition,
} from '../repositories/playback.repository.interface';

interface StoredLesson extends PlaybackLessonTarget, PlaybackLessonRef {}

/** Позиции в памяти — с тем же ключом (userId, lessonId), что и в БД */
export class InMemoryPlaybackRepository implements IPlaybackRepository {
	public readonly courses = new Map<string, PlaybackCourseTarget & { slug: string }>();
	public readonly lessons = new Map<string, StoredLesson>();
	public readonly access = new Set<string>();
	public readonly positions = new Map<string, SavePlaybackPosition>();

	public addCourse(slug: string, isPublished = true): this {
		this.courses.set(slug, { id: `course-${slug}`, slug, isPublished });
		return this;
	}

	public addLesson(
		slug: string,
		sequenceOrder: number,
		options: { isFree?: boolean; durationSeconds?: number } = {},
	): this {
		const course = this.courses.get(slug);
		if (!course) throw new Error(`Нет курса ${slug}`);
		const id = `${slug}-l${sequenceOrder}`;
		this.lessons.set(id, {
			id,
			courseId: course.id,
			title: `Урок ${sequenceOrder}`,
			sequenceOrder,
			isFree: options.isFree ?? true,
			isCoursePublished: course.isPublished,
			durationSeconds: options.durationSeconds ?? 600,
		});
		return this;
	}

	public grantAccess(slug: string, userId: string): this {
		this.access.add(`course-${slug}:${userId}`);
		return this;
	}

	public async findLesson(lessonId: string): Promise<PlaybackLessonTarget | null> {
		const lesson = this.lessons.get(lessonId);
		return lesson
			? {
					id: lesson.id,
					courseId: lesson.courseId,
					isFree: lesson.isFree,
					isCoursePublished: lesson.isCoursePublished,
					durationSeconds: lesson.durationSeconds,
				}
			: null;
	}

	public async findCourseBySlug(slug: string): Promise<PlaybackCourseTarget | null> {
		const course = this.courses.get(slug);
		return course ? { id: course.id, isPublished: course.isPublished } : null;
	}

	public async hasCourseAccess(courseId: string, userId: string): Promise<boolean> {
		return this.access.has(`${courseId}:${userId}`);
	}

	public async findPosition(
		userId: string,
		lessonId: string,
	): Promise<PlaybackPosition | null> {
		const row = this.positions.get(`${userId}:${lessonId}`);
		return row ? this.toPosition(row) : null;
	}

	public async savePosition(data: SavePlaybackPosition): Promise<void> {
		this.positions.set(`${data.userId}:${data.lessonId}`, { ...data });
	}

	public async findLatestInCourse(
		courseId: string,
		userId: string,
	): Promise<PlaybackPositionWithLesson | null> {
		let latest: PlaybackPositionWithLesson | null = null;
		for (const row of this.positions.values()) {
			const lesson = this.lessons.get(row.lessonId);
			if (row.userId !== userId || lesson?.courseId !== courseId) continue;
			if (!latest || row.updatedAt.getTime() > latest.updatedAt.getTime()) {
				latest = { ...this.toPosition(row), lesson: this.toRef(lesson) };
			}
		}
		return latest;
	}

	public async findNextLesson(
		courseId: string,
		afterSequenceOrder: number,
	): Promise<PlaybackLessonRef | null> {
		const next = [...this.lessons.values()]
			.filter(
				(item) => item.courseId === courseId && item.sequenceOrder > afterSequenceOrder,
			)
			.sort((a, b) => a.sequenceOrder - b.sequenceOrder)[0];
		return next ? this.toRef(next) : null;
	}

	private toPosition(row: SavePlaybackPosition): PlaybackPosition {
		return {
			lessonId: row.lessonId,
			positionSeconds: row.positionSeconds,
			durationSeconds: row.durationSeconds,
			updatedAt: row.updatedAt,
		};
	}

	private toRef(lesson: StoredLesson): PlaybackLessonRef {
		return { id: lesson.id, title: lesson.title, sequenceOrder: lesson.sequenceOrder };
	}
}
