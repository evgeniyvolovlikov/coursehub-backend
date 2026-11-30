import { formatArticleCode } from '../article-code';
import { findModuleRangeProblems, resolveModule } from '../module-ranges';
import {
	SYLLABUS_ARTICLES,
	SYLLABUS_LESSONS,
	SYLLABUS_LESSON_ARTICLE_CODES,
	SYLLABUS_MODULES,
	SYLLABUS_TOTAL_ARTICLES,
	SYLLABUS_TOTAL_LESSONS,
} from './index';

/**
 * Эталон курса (силлабус + план статей) — источник для seed и сверки.
 * Эти проверки ловят ошибку в данных до того, как она попадёт в базу:
 * урок без модуля, статья без урока, расхождение колонки «Статьи» и итогов по модулям.
 */
describe('эталон курса', () => {
	describe('уроки и модули', () => {
		it('уроки пронумерованы сквозь, 1…6, без пропусков и повторов', () => {
			const numbers = SYLLABUS_LESSONS.map((lesson) => lesson.number);
			const expected = Array.from({ length: SYLLABUS_TOTAL_LESSONS }, (_, i) => i + 1);

			expect(numbers).toEqual(expected);
		});

		it('диапазоны модулей идут встык и покрывают все уроки', () => {
			expect(
				findModuleRangeProblems(SYLLABUS_MODULES, {
					coverUpTo: SYLLABUS_TOTAL_LESSONS,
				}),
			).toEqual([]);
		});

		it('модули пронумерованы 00…02 по порядку', () => {
			expect(SYLLABUS_MODULES.map((module) => module.orderIndex)).toEqual(
				Array.from({ length: SYLLABUS_MODULES.length }, (_, i) => i),
			);
		});

		it('у каждого урока ровно один модуль', () => {
			for (const lesson of SYLLABUS_LESSONS) {
				expect(resolveModule(lesson.number, SYLLABUS_MODULES)).not.toBeNull();
			}
		});
	});

	describe('статьи', () => {
		it(`в плане ${SYLLABUS_TOTAL_ARTICLES} статей с уникальными кодами и слагами`, () => {
			const codes = new Set(SYLLABUS_ARTICLES.map((article) => article.code));
			const slugs = new Set(SYLLABUS_ARTICLES.map((article) => article.slug));

			expect(SYLLABUS_ARTICLES).toHaveLength(SYLLABUS_TOTAL_ARTICLES);
			expect(codes.size).toBe(SYLLABUS_TOTAL_ARTICLES);
			expect(slugs.size).toBe(SYLLABUS_TOTAL_ARTICLES);
		});

		it('код статьи совпадает с её типом и номером', () => {
			for (const article of SYLLABUS_ARTICLES) {
				expect(formatArticleCode(article)).toBe(article.code);
			}
		});

		it('у каждой статьи есть хотя бы один урок в пределах курса', () => {
			for (const article of SYLLABUS_ARTICLES) {
				expect(article.lessons.length).toBeGreaterThan(0);
				for (const lesson of article.lessons) {
					expect(lesson).toBeGreaterThanOrEqual(1);
					expect(lesson).toBeLessThanOrEqual(SYLLABUS_TOTAL_LESSONS);
				}
			}
		});
	});

	describe('связь «статья → урок» сходится с колонкой «Статьи» силлабуса', () => {
		it('каждая привязка из плана статей есть в колонке урока', () => {
			const missing = SYLLABUS_ARTICLES.flatMap((article) =>
				article.lessons
					.filter(
						(lesson) =>
							!SYLLABUS_LESSON_ARTICLE_CODES[lesson]?.includes(article.code),
					)
					.map((lesson) => `${article.code} → урок ${lesson}`),
			);

			expect(missing).toEqual([]);
		});

		it('каждый код из колонки урока есть в плане статей с этим уроком', () => {
			const byCode = new Map(SYLLABUS_ARTICLES.map((article) => [article.code, article]));
			const extra = Object.entries(SYLLABUS_LESSON_ARTICLE_CODES).flatMap(
				([lesson, codes]) =>
					codes
						.filter((code) => !byCode.get(code)?.lessons.includes(Number(lesson)))
						.map((code) => `урок ${lesson} → ${code}`),
			);

			expect(extra).toEqual([]);
		});
	});

	it('число статей в обзорной таблице = уникальные статьи на уроках модуля', () => {
		const mismatches = SYLLABUS_MODULES.flatMap((module) => {
			const articles = SYLLABUS_ARTICLES.filter((article) =>
				article.lessons.some(
					(lesson) => resolveModule(lesson, SYLLABUS_MODULES) === module,
				),
			);
			return articles.length === module.articles
				? []
				: [
						`модуль ${module.orderIndex}: ${articles.length}, в таблице ${module.articles}`,
					];
		});

		expect(mismatches).toEqual([]);
	});
});
