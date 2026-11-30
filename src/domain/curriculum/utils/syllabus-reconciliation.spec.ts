import {
	SYLLABUS_ARTICLES,
	SYLLABUS_LESSONS,
	SYLLABUS_MODULES,
} from '@domain/shared/curriculum/syllabus';

import type {
	CourseCurriculumSnapshot,
	CurriculumArticle,
	CurriculumLesson,
	CurriculumLink,
} from '../entities/curriculum.entity';
import { formatNumberList, reconcileWithSyllabus } from './syllabus-reconciliation';

const COURSE = { id: 'course', slug: 'regression-course' };

const lessonId = (n: number): string => `lesson-${n}`;

const ARTICLES: readonly CurriculumArticle[] = SYLLABUS_ARTICLES.map(
	(article): CurriculumArticle => ({
		id: `article-${article.code}`,
		slug: article.slug,
		title: article.title,
		status: 'DRAFT',
		kind: article.kind,
		kindNumber: article.kindNumber,
		priority: article.priority,
	}),
);

/** База, заполненная ровно по эталону: так её создаёт seed */
function seededSnapshot(): CourseCurriculumSnapshot {
	const lessons: CurriculumLesson[] = SYLLABUS_LESSONS.map((lesson) => ({
		id: lessonId(lesson.number),
		courseId: COURSE.id,
		number: lesson.number,
		title: lesson.title,
	}));
	const links: CurriculumLink[] = SYLLABUS_ARTICLES.flatMap((plan, index) =>
		plan.lessons.map((n) => ({ lessonId: lessonId(n), article: ARTICLES[index] })),
	).filter((link): link is CurriculumLink => link.article !== undefined);
	const modules = SYLLABUS_MODULES.map((module) => ({
		id: `module-${module.orderIndex}`,
		title: module.title,
		orderIndex: module.orderIndex,
		lessonFrom: module.lessonFrom,
		lessonTo: module.lessonTo,
	}));
	return { modules, lessons, links };
}

/**
 * Сверка базы с силлабусом: то, что печатает pnpm db:seed:check и видит админ.
 * Считает агрегаты тем же кодом, что API, поэтому «сошлось здесь» = «сошлось на сайте».
 */
describe('reconcileWithSyllabus', () => {
	it('база по эталону — расхождений нет', () => {
		const result = reconcileWithSyllabus(COURSE, seededSnapshot(), ARTICLES);

		expect(result.problems).toEqual([]);
		expect(result.coverage.totals.lessons).toBe(6);
		expect(result.coverage.totals.articles).toBe(6);
	});

	it('убрали статью с урока — видно и урок, и итог модуля', () => {
		const snapshot = seededSnapshot();
		const links = snapshot.links.filter(
			(link) => !(link.lessonId === lessonId(3) && link.article.slug.startsWith('gl-01')),
		);

		const { problems } = reconcileWithSyllabus(COURSE, { ...snapshot, links }, ARTICLES);

		expect(problems).toContainEqual(expect.stringMatching(/^Урок 3: статьи .*Зд-01/));
		expect(problems.join('\n')).toContain('Гл-01');
	});

	it('урока нет в базе', () => {
		const snapshot = seededSnapshot();
		const lessons = snapshot.lessons.filter((lesson) => lesson.number !== 4);

		const { problems } = reconcileWithSyllabus(COURSE, { ...snapshot, lessons }, ARTICLES);

		expect(problems).toContain('Нет уроков: 4.');
	});

	it('урок вне силлабуса', () => {
		const snapshot = seededSnapshot();
		const extra = { id: lessonId(7), courseId: COURSE.id, number: 7, title: 'Лишний' };

		const { problems } = reconcileWithSyllabus(
			COURSE,
			{ ...snapshot, lessons: [...snapshot.lessons, extra] },
			ARTICLES,
		);

		expect(problems).toContain('Уроки вне силлабуса (1–6): 7.');
	});

	it('статья с кодом, но без уроков', () => {
		const snapshot = seededSnapshot();
		const orphan = ARTICLES.find((article) => article.slug.startsWith('zd-02'));
		const links = snapshot.links.filter((link) => link.article !== orphan);

		const { problems } = reconcileWithSyllabus(COURSE, { ...snapshot, links }, ARTICLES);

		expect(problems).toContain('Статьи с кодом без уроков: Зд-02.');
	});
});

describe('formatNumberList', () => {
	it.each([
		[[1, 2, 3, 7], '1–3, 7'],
		[[5], '5'],
		[[3, 1, 2, 2], '1–3'],
		[[], ''],
	])('%p → «%s»', (numbers, expected) => {
		expect(formatNumberList(numbers)).toBe(expected);
	});
});
