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

type CourseInput = Omit<CourseEntity, 'id' | 'createdAt' | 'updatedAt'>;
type SectionInput = Omit<CourseSectionEntity, 'id' | 'createdAt' | 'updatedAt'>;
type LessonInput = Omit<LessonEntity, 'id' | 'createdAt' | 'updatedAt'>;

// Токен перенесён в @domain/shared/repository-tokens
export interface ICourseRepository {
	// --- Courses ---
	listPublishedCourses(): Promise<CourseListItem[]>;
	listOwnedCourses(ownerId: string): Promise<CourseListItem[]>;
	listPendingCourses(): Promise<CourseListItem[]>;
	/** Сериализует операции записи одного курса до завершения транзакции. */
	withCourseLock<T>(courseId: string, work: () => Promise<T>): Promise<T>;
	findCourseById(id: string): Promise<CourseEntity | null>;
	findCourseBySlug(slug: string): Promise<CourseEntity | null>;
	findCourseSkeletonBySlug(
		slug: string,
		userId?: string,
	): Promise<CourseSkeletonEntity | null>;
	createCourse(data: CourseInput): Promise<CourseEntity>;
	updateCourse(id: string, data: Partial<CourseInput>): Promise<CourseEntity>;
	deleteCourse(id: string): Promise<void>;

	// --- Sections ---
	findSectionById(id: string): Promise<CourseSectionEntity | null>;
	findSectionByCourseIdAndSlug(
		courseId: string,
		slug: string,
	): Promise<CourseSectionEntity | null>;
	findSectionsByCourseId(courseId: string): Promise<CourseSectionEntity[]>;
	createSection(data: SectionInput): Promise<CourseSectionEntity>;
	/** Диапазон уроков через этот метод не меняется — только replaceModuleRanges */
	updateSection(
		id: string,
		data: Partial<Pick<SectionInput, 'title' | 'slug' | 'orderIndex'>>,
	): Promise<CourseSectionEntity>;
	deleteSection(id: string): Promise<void>;

	// --- Modules (секции с диапазоном уроков) ---
	/** Только секции с заданным диапазоном, по возрастанию lessonFrom */
	findModuleRanges(courseId: string): Promise<CourseModuleRange[]>;
	/**
	 * Атомарно: диапазоны всех секций курса заменяются на ranges (не указанные секции
	 * перестают быть модулями), уроки получают вычисленные модули из assignments.
	 */
	replaceModuleRanges(
		courseId: string,
		ranges: readonly ModuleRangeInput[],
		assignments: readonly LessonModuleAssignment[],
	): Promise<void>;

	// --- Lessons ---
	findLessonById(lessonId: string, userId?: string): Promise<LessonDetailEntity | null>;
	/** id урока с этим сквозным номером в курсе или null */
	findLessonIdByNumber(courseId: string, sequenceOrder: number): Promise<string | null>;
	findLessonNumbers(courseId: string): Promise<LessonNumberRecord[]>;
	/** @throws LessonNumberTakenException при нарушении уникальности номера */
	createLesson(data: LessonInput): Promise<LessonEntity>;
	/** @throws LessonNumberTakenException при нарушении уникальности номера */
	updateLesson(
		id: string,
		data: Partial<Omit<LessonInput, 'courseId'>>,
	): Promise<LessonEntity>;
	deleteLesson(id: string): Promise<void>;

	// --- Access & progress ---
	checkUserAccess(courseId: string, userId: string): Promise<boolean>;
	grantUserAccess(courseId: string, userId: string): Promise<void>;
	listAccessibleCourses(userId: string): Promise<CourseListItem[]>;
	/** Атомарно переключает флаг и возвращает новое состояние */
	toggleLessonProgress(userId: string, lessonId: string): Promise<boolean>;
	/** Только счётчики (COUNT в БД); процент — бизнес-правило и считается в use-case */
	countLessonProgress(courseId: string, userId: string): Promise<LessonProgressCounts>;
}
