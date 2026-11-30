import type { ArticleKind } from '@domain/shared/curriculum';

/**
 * Срез «Статья → Урок → Модуль». Собственные минимальные типы, а не импорт сущностей
 * course/article: прямой импорт соседних доменов запрещён границами архитектуры.
 * Связь хранится в одной таблице (статья ↔ урок); модули статьи, колонка «Статьи»
 * силлабуса и агрегаты по модулям вычисляются из неё и никогда не хранятся.
 */

export type CurriculumArticleStatus = 'DRAFT' | 'ARCHIVED' | 'PUBLISHED';
export type CurriculumArticlePriority = 'P1' | 'P2' | 'P3';

// --- Данные из хранилища ---

export interface CurriculumCourse {
	id: string;
	slug: string;
	title: string;
	isPublished: boolean;
}

/** Модуль курса = секция с диапазоном уроков (совместим с ModuleRange) */
export interface CurriculumModule {
	id: string;
	title: string;
	orderIndex: number;
	lessonFrom: number;
	lessonTo: number;
}

export interface CurriculumLesson {
	id: string;
	courseId: string;
	/** Сквозной номер урока (sequenceOrder) */
	number: number;
	title: string;
}

export interface CurriculumLessonWithCourse extends CurriculumLesson {
	courseSlug: string;
	isCoursePublished: boolean;
}

export interface CurriculumArticle {
	id: string;
	slug: string;
	title: string;
	status: CurriculumArticleStatus;
	kind: ArticleKind | null;
	kindNumber: number | null;
	priority: CurriculumArticlePriority | null;
}

/** Строка связи статья ↔ урок с данными статьи */
export interface CurriculumLink {
	lessonId: string;
	article: CurriculumArticle;
}

/** Всё, что нужно для вычислений по одному курсу */
export interface CourseCurriculumSnapshot {
	modules: readonly CurriculumModule[];
	lessons: readonly CurriculumLesson[];
	links: readonly CurriculumLink[];
}

// --- Ответы ---

export interface ModuleRef {
	id: string;
	/** Номер модуля как в силлабусе: «02» */
	number: string;
	title: string;
	lessonFrom: number;
	lessonTo: number;
}

export interface ArticleLessonRef {
	id: string;
	number: number;
	title: string;
	courseId: string;
	/** Для ссылки «Смотреть в уроке N»: /courses/:slug/lessons/:id */
	courseSlug: string;
}

/** Уроки и модули статьи (GET /articles/:id, PUT /articles/:id/lessons) */
export interface ArticleCurriculum {
	lessons: ArticleLessonRef[];
	modules: ModuleRef[];
}

/** Статья в боковой панели урока */
export interface PanelArticle {
	id: string;
	slug: string;
	title: string;
	code: string;
	kind: ArticleKind;
	kindNumber: number;
	priority: CurriculumArticlePriority | null;
	status: CurriculumArticleStatus;
	/** Номера всех уроков статьи в курсе: «Смотреть в уроке N» */
	lessons: number[];
}

/**
 * scope = lesson — статьи текущего урока; module — у урока статей нет,
 * показаны статьи его модуля (правило «Плана статей боковой панели»).
 */
export interface LessonPanelArticles {
	lessonId: string;
	lessonNumber: number;
	module: ModuleRef | null;
	scope: 'lesson' | 'module';
	items: PanelArticle[];
}

/**
 * Статья каталога курса (фильтр справочника): статья панели + id модулей её уроков.
 * Модули вычисляет сервер (resolveModule по номерам уроков), клиент только фильтрует.
 */
export interface CatalogArticle extends PanelArticle {
	/** id модулей, в которые входят уроки статьи, по порядку модулей */
	moduleIds: string[];
}

/** GET /courses/:slug/articles — все статьи курса с кодом для фильтра справочника */
export interface CourseArticleCatalog {
	courseId: string;
	courseSlug: string;
	/** Модули курса по порядку уроков — группы и область «Модуль» в фильтре */
	modules: ModuleRef[];
	/** Отсортированы как в «Плане статей»: Гл → Шп → Ал → Зд, внутри типа по номеру */
	items: CatalogArticle[];
}

/**
 * Ссылка на статью по коду для колонки «Статьи» и обзорной таблицы.
 * Код виден всегда (силлабус показывает и запланированные статьи), а id/slug/title —
 * только опубликованных (или админу): черновик нельзя открыть по ссылке.
 */
export interface ArticleCodeRef {
	code: string;
	kind: ArticleKind;
	kindNumber: number;
	published: boolean;
	id: string | null;
	slug: string | null;
	title: string | null;
}

/** Колонка «Статьи» силлабуса: id урока → статьи урока */
export type LessonArticlesIndex = Record<string, ArticleCodeRef[]>;

export interface ModuleCoverage {
	module: ModuleRef;
	/** Уроков в модуле по силлабусу (размер диапазона) */
	lessonsTotal: number;
	/** Уроков модуля, уже созданных в курсе */
	lessonsCreated: number;
	/** Уроков модуля, у которых есть хотя бы одна статья */
	lessonsWithArticles: number;
	/** Уникальных статей модуля (статья с уроками из двух модулей видна в обоих) */
	articlesCount: number;
	articles: ArticleCodeRef[];
}

/** Обзорная таблица силлабуса: статьи по модулям */
export interface CourseArticleCoverage {
	courseId: string;
	courseSlug: string;
	modules: ModuleCoverage[];
	totals: {
		lessons: number;
		lessonsWithArticles: number;
		/** Уникальных статей в курсе — НЕ сумма по модулям */
		articles: number;
		/** Сумма articlesCount по модулям (больше articles на число статей из 2+ модулей) */
		articlesAcrossModules: number;
	};
	/** Статьи с кодом без единого урока курса — нарушение «Плана статей» */
	articlesWithoutLessons: ArticleCodeRef[];
	/** Номера уроков со статьями, которые не входят ни в один модуль */
	lessonsOutsideModules: number[];
}
