import type { BaseEntity } from '@domain/shared/base-entity';

export type CourseStatus = 'DRAFT' | 'PENDING_REVIEW' | 'PUBLISHED' | 'REJECTED';

export interface CourseEntity extends BaseEntity {
	slug: string;
	title: string;
	description: string;
	isPublished: boolean;
	/** Цена в копейках RUB; опционально для прежних фикстур. */
	priceMinor?: number;
	/** Опционально для старых фикстур; в БД статус обязателен. */
	status?: CourseStatus;
	/** null — существующий курс без назначенного владельца; управляет ADMIN. */
	ownerId?: string | null;
}

export const courseStatusOf = (
	course: Pick<CourseEntity, 'status' | 'isPublished'>,
): CourseStatus => course.status ?? (course.isPublished ? 'PUBLISHED' : 'DRAFT');

/** Карточка каталога без содержимого уроков и внутренних данных владельца. */
export type CourseListItem = Pick<
	CourseEntity,
	'id' | 'slug' | 'title' | 'description' | 'isPublished' | 'status' | 'priceMinor'
>;

/**
 * Секция курса. Секция с заданным диапазоном уроков — модуль силлабуса
 * (00 · Старт … 15 · Собеседования). Диапазон меняется только целиком для всего курса
 * (ReplaceModuleRangesUseCase): правка одной секции неизбежно рвёт непрерывность.
 */
export interface CourseSectionEntity extends BaseEntity {
	courseId: string;
	title: string;
	slug: string;
	orderIndex: number;
	/** Первый урок модуля, включительно; null — секция не является модулем */
	lessonFrom: number | null;
	/** Последний урок модуля, включительно; null — секция не является модулем */
	lessonTo: number | null;
}

/** Модуль курса: секция с заданным диапазоном уроков */
export interface CourseModuleRange {
	sectionId: string;
	title: string;
	orderIndex: number;
	lessonFrom: number;
	lessonTo: number;
}

/** Новый диапазон модуля во входных данных ReplaceModuleRangesUseCase */
export interface ModuleRangeInput {
	sectionId: string;
	lessonFrom: number;
	lessonTo: number;
}

/** Минимум данных урока для пересчёта модулей */
export interface LessonNumberRecord {
	id: string;
	sequenceOrder: number;
	sectionId: string | null;
}

/** Модуль, вычисленный для урока */
export interface LessonModuleAssignment {
	lessonId: string;
	sectionId: string;
}

export interface ReplaceModuleRangesResult {
	modules: CourseModuleRange[];
	/** Сколько уроков сменили модуль после пересчёта */
	lessonsReassigned: number;
}

export interface LessonTextBlock {
	type: 'TEXT';
	data: {
		content: string;
		format: 'HTML' | 'MARKDOWN';
	};
}

export interface LessonEntity extends BaseEntity {
	courseId: string;
	/** Модуль урока. Вычисляется сервером по sequenceOrder, если у курса заданы модули */
	sectionId: string | null;
	/** Сквозной номер урока в курсе (1..N), уникален в курсе */
	sequenceOrder: number;
	title: string;
	description: string | null;
	block?: LessonTextBlock | null;
	videoUrl: string | null;
	durationSeconds: number;
	isFree: boolean;
	hasCodeEditor: boolean;
}

export type LessonDetailEntity = Omit<LessonEntity, 'createdAt' | 'updatedAt'> & {
	isCompleted?: boolean;
};

/**
 * Урок в скелете курса. videoUrl не отдаётся (ссылка на видео — только в уроке с доступом),
 * вместо него — вычисленный признак готовности (см. isLessonReady).
 */
export type CourseSkeletonLessonEntity = Omit<LessonDetailEntity, 'courseId' | 'videoUrl'> & {
	/** Есть видео или непустой текст. false — «Готовится» */
	isReady: boolean;
};

export interface CourseSkeletonSectionEntity {
	id: string;
	title: string;
	slug: string;
	orderIndex: number;
	lessonFrom: number | null;
	lessonTo: number | null;
	lessons: CourseSkeletonLessonEntity[];
}

export type CourseSkeletonEntity = Omit<CourseEntity, 'createdAt' | 'updatedAt'> & {
	sections: CourseSkeletonSectionEntity[];
	/**
	 * Уроки без секции (созданы без sectionId или их секцию удалили — FK ON DELETE SET NULL).
	 * Раньше они не попадали в скелет, но учитывались в прогрессе курса: прогресс
	 * не мог дойти до 100%. Отдельное поле, а не «виртуальная секция» — изменение
	 * аддитивное и не ломает клиентов, которые перебирают sections.
	 */
	unsectionedLessons: CourseSkeletonLessonEntity[];
};

export interface LessonProgressCounts {
	total: number;
	completed: number;
}

export interface CourseProgressEntity {
	courseId: string;
	courseSlug: string;
	courseTitle: string;
	totalLessons: number;
	completedLessons: number;
	percentage: number;
}
