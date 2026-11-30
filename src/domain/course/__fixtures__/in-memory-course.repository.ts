import type {
	CourseEntity,
	CourseListItem,
	CourseModuleRange,
	CourseSectionEntity,
	CourseSkeletonEntity,
	LessonDetailEntity,
	LessonEntity,
	LessonModuleAssignment,
	LessonNumberRecord,
	LessonProgressCounts,
	ModuleRangeInput,
} from '../entities/course.entity';
import { LessonNumberTakenException } from '../exceptions/lesson-number-taken.exception';
import type { ICourseRepository } from '../repositories/course.repository.interface';

const notUsed = (method: string): never => {
	throw new Error(`InMemoryCourseRepository.${method} не используется в тестах`);
};

const AT = new Date('2026-10-18T00:00:00.000Z');

/** Репозиторий курса в памяти: ведёт себя как Prisma-реализация в части, нужной use-case'ам */
export class InMemoryCourseRepository implements ICourseRepository {
	public readonly courses = new Map<string, CourseEntity>();
	public readonly sections = new Map<string, CourseSectionEntity>();
	public readonly lessons = new Map<string, LessonEntity>();
	/** Доступ к курсу: «courseId:userId» */
	public readonly access = new Set<string>();
	/** Пройденные уроки: «userId:lessonId» */
	public readonly progress = new Set<string>();
	private seq = 0;

	// --- Наполнение ---

	public addCourse(id: string, slug = id): CourseEntity {
		const course: CourseEntity = {
			id,
			slug,
			title: slug,
			description: '',
			isPublished: true,
			createdAt: AT,
			updatedAt: AT,
		};
		this.courses.set(id, course);
		return course;
	}

	public addSection(
		courseId: string,
		id: string,
		orderIndex: number,
		range: { lessonFrom: number; lessonTo: number } | null = null,
	): CourseSectionEntity {
		const section: CourseSectionEntity = {
			id,
			courseId,
			title: `Модуль ${orderIndex}`,
			slug: id,
			orderIndex,
			lessonFrom: range?.lessonFrom ?? null,
			lessonTo: range?.lessonTo ?? null,
			createdAt: AT,
			updatedAt: AT,
		};
		this.sections.set(id, section);
		return section;
	}

	public addLesson(
		courseId: string,
		sequenceOrder: number,
		sectionId: string | null = null,
		id = `lesson-${sequenceOrder}`,
	): LessonEntity {
		const lesson: LessonEntity = {
			id,
			courseId,
			sectionId,
			sequenceOrder,
			title: `Урок ${sequenceOrder}`,
			description: null,
			block: null,
			videoUrl: null,
			durationSeconds: 0,
			isFree: true,
			hasCodeEditor: false,
			createdAt: AT,
			updatedAt: AT,
		};
		this.lessons.set(id, lesson);
		return lesson;
	}

	// --- Courses ---
	private listCourses(predicate: (course: CourseEntity) => boolean): CourseListItem[] {
		return [...this.courses.values()]
			.filter(predicate)
			.sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id))
			.map(({ id, slug, title, description, isPublished, status, priceMinor }) => ({
				id,
				slug,
				title,
				description,
				isPublished,
				...(status !== undefined && { status }),
				...(priceMinor !== undefined && { priceMinor }),
			}));
	}

	public async listPublishedCourses(): Promise<CourseListItem[]> {
		return this.listCourses((course) => course.isPublished);
	}

	public async listOwnedCourses(ownerId: string): Promise<CourseListItem[]> {
		return this.listCourses((course) => course.ownerId === ownerId);
	}

	public async listPendingCourses(): Promise<CourseListItem[]> {
		return this.listCourses((course) => course.status === 'PENDING_REVIEW');
	}

	public async withCourseLock<T>(_courseId: string, work: () => Promise<T>): Promise<T> {
		return work();
	}

	public async findCourseById(id: string): Promise<CourseEntity | null> {
		return this.courses.get(id) ?? null;
	}

	public async findCourseBySlug(slug: string): Promise<CourseEntity | null> {
		return [...this.courses.values()].find((c) => c.slug === slug) ?? null;
	}

	public async findCourseSkeletonBySlug(): Promise<CourseSkeletonEntity | null> {
		return notUsed('findCourseSkeletonBySlug');
	}

	public async createCourse(
		data: Omit<CourseEntity, 'id' | 'createdAt' | 'updatedAt'>,
	): Promise<CourseEntity> {
		const course: CourseEntity = {
			...data,
			status: data.status ?? (data.isPublished ? 'PUBLISHED' : 'DRAFT'),
			id: `course-${++this.seq}`,
			createdAt: AT,
			updatedAt: AT,
		};
		this.courses.set(course.id, course);
		return course;
	}

	public async updateCourse(
		id: string,
		data: Partial<Omit<CourseEntity, 'id' | 'createdAt' | 'updatedAt'>>,
	): Promise<CourseEntity> {
		const current = this.courses.get(id);
		if (!current) throw new Error('course not found');
		const updated: CourseEntity = {
			...current,
			...data,
			status:
				data.status ??
				(data.isPublished === undefined
					? current.status
					: data.isPublished
						? 'PUBLISHED'
						: 'DRAFT'),
		};
		this.courses.set(id, updated);
		return updated;
	}

	public async deleteCourse(id: string): Promise<void> {
		this.courses.delete(id);
	}

	// --- Sections ---

	public async findSectionById(id: string): Promise<CourseSectionEntity | null> {
		return this.sections.get(id) ?? null;
	}

	public async findSectionByCourseIdAndSlug(
		courseId: string,
		slug: string,
	): Promise<CourseSectionEntity | null> {
		return (
			[...this.sections.values()].find(
				(s) => s.courseId === courseId && s.slug === slug,
			) ?? null
		);
	}

	public async findSectionsByCourseId(courseId: string): Promise<CourseSectionEntity[]> {
		return [...this.sections.values()].filter((s) => s.courseId === courseId);
	}

	public async createSection(
		data: Omit<CourseSectionEntity, 'id' | 'createdAt' | 'updatedAt'>,
	): Promise<CourseSectionEntity> {
		const section = { ...data, id: `section-${++this.seq}`, createdAt: AT, updatedAt: AT };
		this.sections.set(section.id, section);
		return section;
	}

	public async updateSection(
		id: string,
		data: Partial<Pick<CourseSectionEntity, 'title' | 'slug' | 'orderIndex'>>,
	): Promise<CourseSectionEntity> {
		const current = this.sections.get(id);
		if (!current) throw new Error('section not found');
		const updated = { ...current, ...data };
		this.sections.set(id, updated);
		return updated;
	}

	public async deleteSection(id: string): Promise<void> {
		this.sections.delete(id);
		for (const lesson of this.lessons.values()) {
			if (lesson.sectionId === id) lesson.sectionId = null; // ON DELETE SET NULL
		}
	}

	// --- Modules ---

	public async findModuleRanges(courseId: string): Promise<CourseModuleRange[]> {
		return [...this.sections.values()]
			.filter((s) => s.courseId === courseId)
			.flatMap((s) =>
				s.lessonFrom !== null && s.lessonTo !== null
					? [
							{
								sectionId: s.id,
								title: s.title,
								orderIndex: s.orderIndex,
								lessonFrom: s.lessonFrom,
								lessonTo: s.lessonTo,
							},
						]
					: [],
			)
			.sort((a, b) => a.lessonFrom - b.lessonFrom);
	}

	public async replaceModuleRanges(
		courseId: string,
		ranges: readonly ModuleRangeInput[],
		assignments: readonly LessonModuleAssignment[],
	): Promise<void> {
		for (const section of this.sections.values()) {
			if (section.courseId === courseId) {
				section.lessonFrom = null;
				section.lessonTo = null;
			}
		}
		for (const range of ranges) {
			const section = this.sections.get(range.sectionId);
			if (!section) throw new Error('section not found');
			section.lessonFrom = range.lessonFrom;
			section.lessonTo = range.lessonTo;
		}
		for (const { lessonId, sectionId } of assignments) {
			const lesson = this.lessons.get(lessonId);
			if (lesson) lesson.sectionId = sectionId;
		}
	}

	// --- Lessons ---

	public async findLessonById(lessonId: string): Promise<LessonDetailEntity | null> {
		const lesson = this.lessons.get(lessonId);
		if (!lesson) return null;
		const { createdAt: _c, updatedAt: _u, ...rest } = lesson;
		return { ...rest };
	}

	public async findLessonIdByNumber(
		courseId: string,
		sequenceOrder: number,
	): Promise<string | null> {
		return (
			[...this.lessons.values()].find(
				(l) => l.courseId === courseId && l.sequenceOrder === sequenceOrder,
			)?.id ?? null
		);
	}

	public async findLessonNumbers(courseId: string): Promise<LessonNumberRecord[]> {
		return [...this.lessons.values()]
			.filter((l) => l.courseId === courseId)
			.map(({ id, sequenceOrder, sectionId }) => ({ id, sequenceOrder, sectionId }))
			.sort((a, b) => a.sequenceOrder - b.sequenceOrder);
	}

	public async createLesson(
		data: Omit<LessonEntity, 'id' | 'createdAt' | 'updatedAt'>,
	): Promise<LessonEntity> {
		// Эмуляция уникального индекса (courseId, sequenceOrder)
		if (await this.findLessonIdByNumber(data.courseId, data.sequenceOrder)) {
			throw new LessonNumberTakenException(data.sequenceOrder);
		}
		const lesson = {
			...data,
			id: `new-lesson-${++this.seq}`,
			createdAt: AT,
			updatedAt: AT,
		};
		this.lessons.set(lesson.id, lesson);
		return lesson;
	}

	public async updateLesson(
		id: string,
		data: Partial<Omit<LessonEntity, 'id' | 'courseId' | 'createdAt' | 'updatedAt'>>,
	): Promise<LessonEntity> {
		const current = this.lessons.get(id);
		if (!current) throw new Error('lesson not found');
		const updated = { ...current, ...data };
		this.lessons.set(id, updated);
		return updated;
	}

	public async deleteLesson(id: string): Promise<void> {
		this.lessons.delete(id);
	}

	// --- Access & progress ---

	public async checkUserAccess(courseId: string, userId: string): Promise<boolean> {
		return this.access.has(`${courseId}:${userId}`);
	}

	public async grantUserAccess(courseId: string, userId: string): Promise<void> {
		this.access.add(`${courseId}:${userId}`);
	}

	public async listAccessibleCourses(userId: string): Promise<CourseListItem[]> {
		return this.listCourses(
			(course) => course.isPublished && this.access.has(`${course.id}:${userId}`),
		);
	}

	public async toggleLessonProgress(userId: string, lessonId: string): Promise<boolean> {
		const key = `${userId}:${lessonId}`;
		if (this.progress.delete(key)) return false;
		this.progress.add(key);
		return true;
	}

	public async countLessonProgress(
		courseId: string,
		userId: string,
	): Promise<LessonProgressCounts> {
		const lessons = [...this.lessons.values()].filter((l) => l.courseId === courseId);
		const completed = lessons.filter((l) => this.progress.has(`${userId}:${l.id}`));
		return { total: lessons.length, completed: completed.length };
	}
}
