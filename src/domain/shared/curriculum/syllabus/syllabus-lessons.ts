export interface SyllabusLesson {
	/** Сквозной номер урока (sequenceOrder) */
	number: number;
	title: string;
}

/** Сквозная нумерация синтетических уроков. */
export const SYLLABUS_LESSONS: readonly SyllabusLesson[] = [
	{ number: 1, title: 'Цель проекта' },
	{ number: 2, title: 'Критерии результата' },
	{ number: 3, title: 'Декомпозиция задач' },
	{ number: 4, title: 'Порядок выполнения' },
	{ number: 5, title: 'Проверка результата' },
	{ number: 6, title: 'Обратная связь' },
];
