import { type ModuleRange, formatModuleNumber, resolveModule } from '@domain/shared/curriculum';
import {
	SYLLABUS_ARTICLES,
	SYLLABUS_LESSON_ARTICLE_CODES,
	SYLLABUS_MODULES,
	SYLLABUS_TOTAL_ARTICLES,
	SYLLABUS_TOTAL_LESSONS,
} from '@domain/shared/curriculum/syllabus';

import type {
	CourseArticleCoverage,
	CourseCurriculumSnapshot,
	CurriculumArticle,
	CurriculumCourse,
} from '../entities/curriculum.entity';
import { buildCourseCoverage, buildLessonArticlesIndex } from './curriculum-views';

/** Эталон, с которым сверяется курс: по умолчанию — синтетический регрессионный курс */
export interface SyllabusReference {
	modules: readonly (ModuleRange & { title: string; articles: number })[];
	totalLessons: number;
	totalArticles: number;
	/** Колонка «Статьи» силлабуса: номер урока → коды */
	lessonArticleCodes: Readonly<Record<number, readonly string[]>>;
	/** Все коды «Плана статей» */
	articleCodes: readonly string[];
}

export const SYLLABUS_REFERENCE: SyllabusReference = {
	modules: SYLLABUS_MODULES,
	totalLessons: SYLLABUS_TOTAL_LESSONS,
	totalArticles: SYLLABUS_TOTAL_ARTICLES,
	lessonArticleCodes: SYLLABUS_LESSON_ARTICLE_CODES,
	articleCodes: SYLLABUS_ARTICLES.map((article) => article.code),
};

export interface SyllabusReconciliation {
	/** Пусто — данные курса сходятся с силлабусом и планом статей */
	problems: string[];
	/** Та же обзорная таблица, что отдаёт GET /courses/:slug/article-coverage (для админа) */
	coverage: CourseArticleCoverage;
}

const SEPARATOR = ' · ';
const formatCodes = (codes: readonly string[]): string =>
	codes.length > 0 ? codes.join(SEPARATOR) : '—';

const sameCodes = (a: readonly string[], b: readonly string[]): boolean =>
	a.length === b.length && a.every((code) => b.includes(code));

/** Свернуть номера в диапазоны для читаемых сообщений: [1,2,3,7] → «1–3, 7» */
export function formatNumberList(numbers: readonly number[]): string {
	const sorted = [...new Set(numbers)].sort((a, b) => a - b);
	const parts: string[] = [];
	for (let i = 0; i < sorted.length; i++) {
		const start = sorted[i] as number;
		let end = start;
		while (sorted[i + 1] === end + 1) end = sorted[++i] as number;
		parts.push(end === start ? String(start) : `${start}–${end}`);
	}
	return parts.join(', ');
}

/**
 * Сверка курса с эталоном. Считает агрегаты тем же buildCourseCoverage, что и API,
 * поэтому «сошлось здесь» означает «сошлось в обзорной таблице на сайте».
 * Проверяется: модули и их диапазоны, наличие всех уроков, колонка «Статьи» каждого урока
 * (в обе стороны), число статей и уроков со статьями по модулям, итог по курсу.
 */
export function reconcileWithSyllabus(
	course: Pick<CurriculumCourse, 'id' | 'slug'>,
	snapshot: CourseCurriculumSnapshot,
	codedArticles: readonly CurriculumArticle[],
	reference: SyllabusReference = SYLLABUS_REFERENCE,
): SyllabusReconciliation {
	// Админский режим: коды черновиков видны, в аналитике считаются все запланированные статьи
	const coverage = buildCourseCoverage(course, snapshot, codedArticles, true);
	const lessonIndex = buildLessonArticlesIndex(snapshot, true);
	const problems: string[] = [];

	// --- Модули ---
	const expectedModules = [...reference.modules].sort((a, b) => a.lessonFrom - b.lessonFrom);
	if (coverage.modules.length !== expectedModules.length) {
		problems.push(
			`Модулей с диапазоном уроков: ${coverage.modules.length}, ` +
				`по силлабусу: ${expectedModules.length}.`,
		);
	}

	expectedModules.forEach((expected, index) => {
		const number = formatModuleNumber(expected.orderIndex);
		const row = coverage.modules[index];
		if (!row) {
			problems.push(`Нет модуля ${number} «${expected.title}».`);
			return;
		}
		const { module } = row;
		if (module.number !== number || module.title !== expected.title) {
			problems.push(
				`Модуль ${index + 1}-й по порядку: в базе ${module.number} «${module.title}», ` +
					`по силлабусу ${number} «${expected.title}».`,
			);
		}
		if (
			module.lessonFrom !== expected.lessonFrom ||
			module.lessonTo !== expected.lessonTo
		) {
			problems.push(
				`Модуль ${number}: уроки ${module.lessonFrom}–${module.lessonTo}, ` +
					`по силлабусу ${expected.lessonFrom}–${expected.lessonTo}.`,
			);
		}

		const expectedLessonsWithArticles = Array.from(
			{ length: expected.lessonTo - expected.lessonFrom + 1 },
			(_, i) => expected.lessonFrom + i,
		).filter((n) => (reference.lessonArticleCodes[n]?.length ?? 0) > 0).length;
		if (row.lessonsWithArticles !== expectedLessonsWithArticles) {
			problems.push(
				`Модуль ${number}: уроков со статьями ${row.lessonsWithArticles}, ` +
					`по плану статей ${expectedLessonsWithArticles}.`,
			);
		}
		if (row.articlesCount !== expected.articles) {
			problems.push(
				`Модуль ${number}: статей ${row.articlesCount}, по силлабусу ${expected.articles}.`,
			);
		}
	});

	// --- Уроки ---
	const lessonByNumber = new Map(snapshot.lessons.map((lesson) => [lesson.number, lesson]));
	const missingLessons: number[] = [];
	for (let n = 1; n <= reference.totalLessons; n++) {
		if (!lessonByNumber.has(n)) missingLessons.push(n);
	}
	if (missingLessons.length > 0) {
		problems.push(`Нет уроков: ${formatNumberList(missingLessons)}.`);
	}

	const extraLessons = snapshot.lessons
		.map((lesson) => lesson.number)
		.filter((n) => n < 1 || n > reference.totalLessons);
	if (extraLessons.length > 0) {
		problems.push(
			`Уроки вне силлабуса (1–${reference.totalLessons}): ${formatNumberList(extraLessons)}.`,
		);
	}

	const outside = snapshot.lessons
		.map((lesson) => lesson.number)
		.filter((n) => n >= 1 && !resolveModule(n, snapshot.modules));
	if (outside.length > 0) {
		problems.push(`Уроки без модуля: ${formatNumberList(outside)}.`);
	}

	// --- Колонка «Статьи» силлабуса, в обе стороны ---
	for (let n = 1; n <= reference.totalLessons; n++) {
		const lesson = lessonByNumber.get(n);
		if (!lesson) continue; // уже в «Нет уроков»
		const actual = (lessonIndex[lesson.id] ?? []).map((ref) => ref.code);
		const expected = reference.lessonArticleCodes[n] ?? [];
		if (!sameCodes(actual, expected)) {
			problems.push(
				`Урок ${n}: статьи ${formatCodes(actual)}, по силлабусу ${formatCodes(expected)}.`,
			);
		}
	}

	// --- Статьи ---
	const existingCodes = new Set(
		coverage.modules.flatMap((row) => row.articles.map((article) => article.code)),
	);
	coverage.articlesWithoutLessons.forEach((article) => existingCodes.add(article.code));
	const missingArticles = reference.articleCodes.filter((code) => !existingCodes.has(code));
	if (missingArticles.length > 0) {
		problems.push(`Нет статей плана: ${formatCodes(missingArticles)}.`);
	}

	if (coverage.articlesWithoutLessons.length > 0) {
		problems.push(
			`Статьи с кодом без уроков: ${formatCodes(
				coverage.articlesWithoutLessons.map((article) => article.code),
			)}.`,
		);
	}

	const unplanned = [...existingCodes].filter(
		(code) => !reference.articleCodes.includes(code),
	);
	if (unplanned.length > 0) {
		problems.push(`Статьи вне плана статей: ${formatCodes(unplanned.sort())}.`);
	}

	if (coverage.totals.articles !== reference.totalArticles) {
		problems.push(
			`Итого статей по курсу: ${coverage.totals.articles}, ` +
				`по силлабусу ${reference.totalArticles}.`,
		);
	}

	return { problems, coverage };
}
