import {
	ARTICLE_KINDS,
	type ArticleKind,
	formatArticleCode,
	formatModuleNumber,
	resolveModule,
} from '@domain/shared/curriculum';

import type {
	ArticleCodeRef,
	ArticleCurriculum,
	ArticleLessonRef,
	CatalogArticle,
	CourseArticleCatalog,
	CourseArticleCoverage,
	CourseCurriculumSnapshot,
	CurriculumArticle,
	CurriculumCourse,
	CurriculumLessonWithCourse,
	CurriculumModule,
	LessonArticlesIndex,
	LessonPanelArticles,
	ModuleCoverage,
	ModuleRef,
	PanelArticle,
} from '../entities/curriculum.entity';

/**
 * Чистые функции «Статья → Урок → Модуль»: из одного снимка курса строятся боковая
 * панель, колонка «Статьи» и обзорная таблица. Модуль урока везде вычисляется одной
 * функцией resolveModule по номеру урока — поэтому три представления не могут разойтись.
 */

/** Статья с кодом (только они участвуют в боковой панели и силлабусе) */
export type CodedArticle = CurriculumArticle & { kind: ArticleKind; kindNumber: number };

export function isCodedArticle(article: CurriculumArticle): article is CodedArticle {
	return article.kind !== null && article.kindNumber !== null;
}

const KIND_ORDER = new Map(ARTICLE_KINDS.map((kind, index) => [kind, index]));

/** Порядок как в «Плане статей»: Гл → Шп → Ал → Зд, внутри типа — по номеру */
export function compareArticleCodes(
	a: { kind: ArticleKind; kindNumber: number },
	b: { kind: ArticleKind; kindNumber: number },
): number {
	return (
		(KIND_ORDER.get(a.kind) ?? 0) - (KIND_ORDER.get(b.kind) ?? 0) ||
		a.kindNumber - b.kindNumber
	);
}

export function toModuleRef(module: CurriculumModule): ModuleRef {
	return {
		id: module.id,
		number: formatModuleNumber(module.orderIndex),
		title: module.title,
		lessonFrom: module.lessonFrom,
		lessonTo: module.lessonTo,
	};
}

/** Опубликованная статья видна всем, неопубликованная — только админу */
export function isArticleVisible(article: CurriculumArticle, isAdmin: boolean): boolean {
	return isAdmin || article.status === 'PUBLISHED';
}

export function toArticleCodeRef(article: CodedArticle, isAdmin: boolean): ArticleCodeRef {
	const visible = isArticleVisible(article, isAdmin);
	return {
		code: formatArticleCode(article),
		kind: article.kind,
		kindNumber: article.kindNumber,
		published: article.status === 'PUBLISHED',
		id: visible ? article.id : null,
		slug: visible ? article.slug : null,
		title: visible ? article.title : null,
	};
}

interface IndexedSnapshot {
	lessonNumberById: Map<string, number>;
	/** articleId → статья и номера её уроков в курсе */
	articles: Map<string, { article: CodedArticle; lessonNumbers: Set<number> }>;
	/** номер урока → id статей урока */
	articleIdsByLesson: Map<number, Set<string>>;
}

function indexSnapshot(snapshot: CourseCurriculumSnapshot): IndexedSnapshot {
	const lessonNumberById = new Map(snapshot.lessons.map((l) => [l.id, l.number]));
	const articles: IndexedSnapshot['articles'] = new Map();
	const articleIdsByLesson: IndexedSnapshot['articleIdsByLesson'] = new Map();

	for (const { lessonId, article } of snapshot.links) {
		const lessonNumber = lessonNumberById.get(lessonId);
		if (lessonNumber === undefined || !isCodedArticle(article)) continue;

		const entry = articles.get(article.id) ?? { article, lessonNumbers: new Set<number>() };
		entry.lessonNumbers.add(lessonNumber);
		articles.set(article.id, entry);

		const ids = articleIdsByLesson.get(lessonNumber) ?? new Set<string>();
		ids.add(article.id);
		articleIdsByLesson.set(lessonNumber, ids);
	}

	return { lessonNumberById, articles, articleIdsByLesson };
}

const sortNumbers = (numbers: Iterable<number>): number[] => [...numbers].sort((a, b) => a - b);

/**
 * Боковая панель урока: статьи урока, а если их нет — статьи модуля урока.
 * Видимость (черновики только админу) применяется до выбора scope: урок, у которого
 * есть лишь черновики, для студента считается уроком без статей.
 */
export function buildLessonPanel(
	snapshot: CourseCurriculumSnapshot,
	lessonId: string,
	isAdmin: boolean,
): LessonPanelArticles | null {
	const lesson = snapshot.lessons.find((l) => l.id === lessonId);
	if (!lesson) return null;

	const index = indexSnapshot(snapshot);
	const module = resolveModule(lesson.number, snapshot.modules);

	const visibleIds = (ids: Iterable<string>): string[] =>
		[...ids].filter((id) => {
			const entry = index.articles.get(id);
			return entry !== undefined && isArticleVisible(entry.article, isAdmin);
		});

	const lessonArticleIds = visibleIds(index.articleIdsByLesson.get(lesson.number) ?? []);

	let scope: LessonPanelArticles['scope'] = 'lesson';
	let articleIds = lessonArticleIds;

	if (lessonArticleIds.length === 0) {
		scope = 'module';
		const moduleIds = new Set<string>();
		if (module) {
			for (const [number, ids] of index.articleIdsByLesson) {
				if (number >= module.lessonFrom && number <= module.lessonTo) {
					ids.forEach((id) => moduleIds.add(id));
				}
			}
		}
		articleIds = visibleIds(moduleIds);
	}

	const items: PanelArticle[] = articleIds
		.flatMap((id) => {
			const entry = index.articles.get(id);
			return entry ? [entry] : [];
		})
		.map(({ article, lessonNumbers }) => ({
			id: article.id,
			slug: article.slug,
			title: article.title,
			code: formatArticleCode(article),
			kind: article.kind,
			kindNumber: article.kindNumber,
			priority: article.priority,
			status: article.status,
			lessons: sortNumbers(lessonNumbers),
		}))
		.sort(compareArticleCodes);

	return {
		lessonId: lesson.id,
		lessonNumber: lesson.number,
		module: module ? toModuleRef(module) : null,
		scope,
		items,
	};
}

/**
 * Каталог статей курса для фильтра справочника. Видимость та же, что у боковой панели:
 * черновики только админу. Статья без уроков в этом курсе в каталог не попадает —
 * она не относится ни к одному уроку (такие видны в обзорной таблице как нарушение).
 */
export function buildCourseCatalog(
	course: Pick<CurriculumCourse, 'id' | 'slug'>,
	snapshot: CourseCurriculumSnapshot,
	isAdmin: boolean,
): CourseArticleCatalog {
	const index = indexSnapshot(snapshot);
	const modules = [...snapshot.modules].sort((a, b) => a.lessonFrom - b.lessonFrom);
	const moduleOrder = new Map(modules.map((module, i) => [module.id, i]));

	const items: CatalogArticle[] = [...index.articles.values()]
		.filter(({ article }) => isArticleVisible(article, isAdmin))
		.map(({ article, lessonNumbers }) => {
			const lessons = sortNumbers(lessonNumbers);
			const moduleIds = [
				...new Set(lessons.flatMap((n) => resolveModule(n, modules)?.id ?? [])),
			].sort((a, b) => (moduleOrder.get(a) ?? 0) - (moduleOrder.get(b) ?? 0));
			return {
				id: article.id,
				slug: article.slug,
				title: article.title,
				code: formatArticleCode(article),
				kind: article.kind,
				kindNumber: article.kindNumber,
				priority: article.priority,
				status: article.status,
				lessons,
				moduleIds,
			};
		})
		.sort(compareArticleCodes);

	return {
		courseId: course.id,
		courseSlug: course.slug,
		modules: modules.map(toModuleRef),
		items,
	};
}

/** Колонка «Статьи» силлабуса: для каждого урока — коды его статей */
export function buildLessonArticlesIndex(
	snapshot: CourseCurriculumSnapshot,
	isAdmin: boolean,
): LessonArticlesIndex {
	const result: LessonArticlesIndex = {};
	const lessonNumberById = new Map(snapshot.lessons.map((l) => [l.id, l.number]));
	const seen = new Map<string, Set<string>>();

	for (const { lessonId, article } of snapshot.links) {
		if (!lessonNumberById.has(lessonId) || !isCodedArticle(article)) continue;
		const lessonSeen = seen.get(lessonId) ?? new Set<string>();
		if (lessonSeen.has(article.id)) continue;
		lessonSeen.add(article.id);
		seen.set(lessonId, lessonSeen);
		(result[lessonId] ??= []).push(toArticleCodeRef(article, isAdmin));
	}

	for (const refs of Object.values(result)) refs.sort(compareArticleCodes);
	return result;
}

/**
 * Обзорная таблица силлабуса. Считаются ВСЕ статьи с кодом, включая черновики:
 * таблица показывает план курса. Уникальность статей — внутри модуля и по курсу;
 * итог по курсу — число уникальных статей, а не сумма по модулям.
 *
 * @param codedArticles все статьи с кодом — для поиска статей без уроков
 */
export function buildCourseCoverage(
	course: Pick<CurriculumCourse, 'id' | 'slug'>,
	snapshot: CourseCurriculumSnapshot,
	codedArticles: readonly CurriculumArticle[],
	isAdmin: boolean,
): CourseArticleCoverage {
	const index = indexSnapshot(snapshot);
	const modules = [...snapshot.modules].sort((a, b) => a.lessonFrom - b.lessonFrom);
	const lessonNumbers = new Set(snapshot.lessons.map((l) => l.number));

	const allArticleIds = new Set<string>();
	let articlesAcrossModules = 0;
	let lessonsTotal = 0;
	let lessonsWithArticlesTotal = 0;

	const moduleRows: ModuleCoverage[] = modules.map((module) => {
		const articleIds = new Set<string>();
		let lessonsCreated = 0;
		let lessonsWithArticles = 0;

		for (let n = module.lessonFrom; n <= module.lessonTo; n++) {
			if (lessonNumbers.has(n)) lessonsCreated++;
			const ids = index.articleIdsByLesson.get(n);
			if (ids && ids.size > 0) {
				lessonsWithArticles++;
				ids.forEach((id) => articleIds.add(id));
			}
		}

		articleIds.forEach((id) => allArticleIds.add(id));
		articlesAcrossModules += articleIds.size;
		const total = module.lessonTo - module.lessonFrom + 1;
		lessonsTotal += total;
		lessonsWithArticlesTotal += lessonsWithArticles;

		return {
			module: toModuleRef(module),
			lessonsTotal: total,
			lessonsCreated,
			lessonsWithArticles,
			articlesCount: articleIds.size,
			articles: [...articleIds]
				.flatMap((id) => {
					const entry = index.articles.get(id);
					return entry ? [toArticleCodeRef(entry.article, isAdmin)] : [];
				})
				.sort(compareArticleCodes),
		};
	});

	const lessonsOutsideModules = sortNumbers(
		[...index.articleIdsByLesson.keys()].filter((n) => !resolveModule(n, modules)),
	);

	const articlesWithoutLessons = codedArticles
		.filter(isCodedArticle)
		.filter((article) => !index.articles.has(article.id))
		.map((article) => toArticleCodeRef(article, isAdmin))
		.sort(compareArticleCodes);

	return {
		courseId: course.id,
		courseSlug: course.slug,
		modules: moduleRows,
		totals: {
			lessons: lessonsTotal,
			lessonsWithArticles: lessonsWithArticlesTotal,
			articles: allArticleIds.size,
			articlesAcrossModules,
		},
		articlesWithoutLessons,
		lessonsOutsideModules,
	};
}

/**
 * Уроки и модули статьи. Уроки неопубликованных курсов видит только админ.
 * modulesByCourse — модули каждого курса, к которому относятся уроки.
 */
export function buildArticleCurriculum(
	lessons: readonly CurriculumLessonWithCourse[],
	modulesByCourse: ReadonlyMap<string, readonly CurriculumModule[]>,
	isAdmin: boolean,
): ArticleCurriculum {
	const visibleLessons = lessons
		.filter((lesson) => isAdmin || lesson.isCoursePublished)
		.sort((a, b) => a.number - b.number);

	const modules = new Map<string, CurriculumModule>();
	for (const lesson of visibleLessons) {
		const module = resolveModule(lesson.number, modulesByCourse.get(lesson.courseId) ?? []);
		if (module) modules.set(module.id, module);
	}

	const lessonRefs: ArticleLessonRef[] = visibleLessons.map((lesson) => ({
		id: lesson.id,
		number: lesson.number,
		title: lesson.title,
		courseId: lesson.courseId,
		courseSlug: lesson.courseSlug,
	}));

	return {
		lessons: lessonRefs,
		modules: [...modules.values()]
			.sort((a, b) => a.lessonFrom - b.lessonFrom)
			.map(toModuleRef),
	};
}
