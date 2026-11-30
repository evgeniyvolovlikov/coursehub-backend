import { InvalidModuleRangesException } from './curriculum.exceptions';

/**
 * Правило силлабуса «урок → модуль» (shared kernel).
 *
 * Модуль урока не хранится как ручной выбор: он однозначно выводится из сквозного номера
 * урока (Lesson.sequenceOrder) по диапазонам модулей (CourseSection.lessonFrom..lessonTo).
 * Функции чистые и не зависят от фреймворка/ORM: их используют домен курса (вычисление
 * sectionId урока) и связка статей (боковая панель, агрегация статей по модулям).
 *
 * Лежит в @domain/shared, а не в одном из срезов: правило нужно и course, и article,
 * а прямой импорт между соседними доменами запрещён границами архитектуры.
 */

/** Минимальная форма диапазона, достаточная для вычислений */
export interface LessonRange {
	/** Первый урок модуля, включительно */
	lessonFrom: number;
	/** Последний урок модуля, включительно */
	lessonTo: number;
}

/** Диапазон модуля с порядковым номером (00 · Старт … 15 · Собеседования) */
export interface ModuleRange extends LessonRange {
	/** Порядок модуля в курсе (CourseSection.orderIndex); номер «02» = orderIndex 2 */
	orderIndex: number;
}

export interface ModuleRangesValidationOptions {
	/**
	 * Номер урока, который диапазоны обязаны покрыть (обычно максимальный sequenceOrder
	 * в курсе). Без него проверяются только форма, порядок и непрерывность.
	 */
	coverUpTo?: number;
}

export const FIRST_LESSON_NUMBER = 1;

const isPositiveInteger = (value: number): boolean =>
	Number.isInteger(value) && value >= FIRST_LESSON_NUMBER;

/**
 * Модуль, которому принадлежит урок, или null, если урок не попал ни в один диапазон
 * (номер вне курса, диапазоны ещё не заданы). Входные диапазоны должны быть валидны
 * (validateModuleRanges) — тогда совпадение не более одного.
 *
 * Generic: возвращается исходный объект (с id, title и т. д.), а не копия.
 */
export function resolveModule<T extends LessonRange>(
	lessonNumber: number,
	ranges: readonly T[],
): T | null {
	if (!isPositiveInteger(lessonNumber)) return null;
	return (
		ranges.find(
			(range) => lessonNumber >= range.lessonFrom && lessonNumber <= range.lessonTo,
		) ?? null
	);
}

/**
 * Собирает ВСЕ нарушения, а не первое: админ исправляет диапазоны за один заход.
 * Пустой массив — диапазоны корректны.
 *
 * Правила:
 *  1. Границы — целые числа ≥ 1, lessonFrom ≤ lessonTo.
 *  2. orderIndex уникален.
 *  3. Порядок модулей совпадает с порядком уроков: модуль с меньшим orderIndex
 *     содержит более ранние уроки (иначе номер «02» показывал бы уроки модуля 05).
 *  4. Диапазоны идут встык с урока 1, без пересечений и дыр: у каждого урока ровно один
 *     модуль — иначе модуль нельзя вычислить однозначно.
 *  5. Если задан coverUpTo — последний диапазон доходит хотя бы до этого урока.
 */
export function findModuleRangeProblems(
	ranges: readonly ModuleRange[],
	options: ModuleRangesValidationOptions = {},
): string[] {
	const problems: string[] = [];

	for (const range of ranges) {
		const label = `Модуль ${formatModuleNumber(range.orderIndex)}`;
		if (!isPositiveInteger(range.lessonFrom) || !isPositiveInteger(range.lessonTo)) {
			problems.push(`${label}: границы диапазона должны быть целыми числами от 1.`);
		} else if (range.lessonFrom > range.lessonTo) {
			problems.push(
				`${label}: начало диапазона (${range.lessonFrom}) больше конца (${range.lessonTo}).`,
			);
		}
	}

	const seenOrder = new Set<number>();
	for (const range of ranges) {
		if (seenOrder.has(range.orderIndex)) {
			problems.push(
				`Порядковый номер модуля ${formatModuleNumber(range.orderIndex)} встречается дважды.`,
			);
		}
		seenOrder.add(range.orderIndex);
	}

	// Дальнейшие проверки осмысленны только для корректных по форме диапазонов
	if (problems.length > 0) return problems;

	const byLessons = [...ranges].sort((a, b) => a.lessonFrom - b.lessonFrom);

	let expectedFrom = FIRST_LESSON_NUMBER;
	let previous: ModuleRange | undefined;
	for (const range of byLessons) {
		const label = `Модуль ${formatModuleNumber(range.orderIndex)}`;

		if (previous && range.orderIndex < previous.orderIndex) {
			problems.push(
				`${label} (уроки ${range.lessonFrom}–${range.lessonTo}) стоит раньше модуля ` +
					`${formatModuleNumber(previous.orderIndex)}, но содержит более поздние уроки.`,
			);
		}

		if (range.lessonFrom < expectedFrom) {
			problems.push(
				`${label}: уроки ${range.lessonFrom}–${Math.min(range.lessonTo, expectedFrom - 1)} ` +
					'уже входят в другой модуль.',
			);
		} else if (range.lessonFrom > expectedFrom) {
			problems.push(
				`Уроки ${expectedFrom}–${range.lessonFrom - 1} не входят ни в один модуль.`,
			);
		}

		expectedFrom = Math.max(expectedFrom, range.lessonTo + 1);
		previous = range;
	}

	const { coverUpTo } = options;
	if (coverUpTo !== undefined && coverUpTo >= expectedFrom) {
		problems.push(
			byLessons.length === 0
				? `Диапазоны модулей не заданы, а в курсе есть уроки до ${coverUpTo}.`
				: `Уроки ${expectedFrom}–${coverUpTo} не входят ни в один модуль.`,
		);
	}

	return problems;
}

/** Бросает InvalidModuleRangesException (400) со списком всех нарушений */
export function validateModuleRanges(
	ranges: readonly ModuleRange[],
	options: ModuleRangesValidationOptions = {},
): void {
	const problems = findModuleRangeProblems(ranges, options);
	if (problems.length > 0) {
		throw new InvalidModuleRangesException(problems);
	}
}

/** 2 → «02»: так модули пронумерованы в силлабусе */
export function formatModuleNumber(orderIndex: number): string {
	return String(orderIndex).padStart(2, '0');
}
