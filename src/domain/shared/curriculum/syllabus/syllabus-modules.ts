import type { ModuleRange } from '../module-ranges';

export type SyllabusPhase =
	'Фундамент' | 'Данные и реактивность' | 'Архитектура и качество' | 'Production и карьера';

export interface SyllabusModule extends ModuleRange {
	title: string;
	/** Слаг секции курса: уникален в курсе, по нему seed находит модуль повторно */
	slug: string;
	phase: SyllabusPhase;
	/** «Итог модуля» из силлабуса */
	summary: string;
	/** Число статей модуля из обзорной таблицы силлабуса */
	articles: number;
}

/** Синтетическая обзорная таблица регрессионного курса. */
export const SYLLABUS_MODULES: readonly SyllabusModule[] = [
	{
		orderIndex: 0,
		title: 'Подготовка',
		slug: 'preparation',
		phase: 'Фундамент',
		summary: 'Определены цели и критерии результата.',
		lessonFrom: 1,
		lessonTo: 2,
		articles: 2,
	},
	{
		orderIndex: 1,
		title: 'Выполнение',
		slug: 'execution',
		phase: 'Данные и реактивность',
		summary: 'Составлен план и проверены шаги.',
		lessonFrom: 3,
		lessonTo: 4,
		articles: 3,
	},
	{
		orderIndex: 2,
		title: 'Завершение',
		slug: 'completion',
		phase: 'Архитектура и качество',
		summary: 'Проверен результат и собрана обратная связь.',
		lessonFrom: 5,
		lessonTo: 6,
		articles: 2,
	},
];

export const SYLLABUS_TOTAL_LESSONS = 6;
