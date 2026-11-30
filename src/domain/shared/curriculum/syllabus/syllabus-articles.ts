import type { ArticleKind } from '../article-code';

export type SyllabusArticlePriority = 'P1' | 'P2' | 'P3';

export interface SyllabusArticle {
	code: string;
	kind: ArticleKind;
	kindNumber: number;
	/** Слаг черновика, который создаёт seed: латиница из кода и названия, стабилен между запусками */
	slug: string;
	title: string;
	priority: SyllabusArticlePriority;
	/** Сквозные номера уроков из колонки «Уроки» плана статей */
	lessons: readonly number[];
}

/** Синтетический план статей: четыре типа, повторное использование между модулями. */
export const SYLLABUS_ARTICLES: readonly SyllabusArticle[] = [
	{
		code: 'Гл-01',
		kind: 'GLOSSARY',
		kindNumber: 1,
		slug: 'gl-01-task',
		title: 'Понятие задачи',
		priority: 'P1',
		lessons: [3],
	},
	{
		code: 'Гл-02',
		kind: 'GLOSSARY',
		kindNumber: 2,
		slug: 'gl-02-goal',
		title: 'Понятие цели',
		priority: 'P2',
		lessons: [1],
	},
	{
		code: 'Шп-01',
		kind: 'CHEATSHEET',
		kindNumber: 1,
		slug: 'shp-01-checklist',
		title: 'Чек-лист проверки',
		priority: 'P1',
		lessons: [1, 5],
	},
	{
		code: 'Ал-01',
		kind: 'ALGORITHM',
		kindNumber: 1,
		slug: 'al-01-priorities',
		title: 'Порядок выбора приоритетов',
		priority: 'P2',
		lessons: [4],
	},
	{
		code: 'Зд-01',
		kind: 'INTERVIEW_TASK',
		kindNumber: 1,
		slug: 'zd-01-planning',
		title: 'Сценарий планирования',
		priority: 'P1',
		lessons: [3],
	},
	{
		code: 'Зд-02',
		kind: 'INTERVIEW_TASK',
		kindNumber: 2,
		slug: 'zd-02-result',
		title: 'Сценарий приёмки',
		priority: 'P3',
		lessons: [6],
	},
];

/** Независимая колонка «Статьи» для двусторонней сверки. */
export const SYLLABUS_LESSON_ARTICLE_CODES: Readonly<Record<number, readonly string[]>> = {
	1: ['Гл-02', 'Шп-01'],
	3: ['Гл-01', 'Зд-01'],
	4: ['Ал-01'],
	5: ['Шп-01'],
	6: ['Зд-02'],
};

export const SYLLABUS_TOTAL_ARTICLES = 6;
