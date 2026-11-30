import {
	LessonModuleMismatchException,
	LessonOutsideModulesException,
	formatModuleNumber,
	resolveModule,
} from '@domain/shared/curriculum';

import type { CourseModuleRange } from '../entities/course.entity';

export interface LessonModuleInput {
	/** Сквозной номер урока после записи */
	lessonNumber: number;
	/**
	 * sectionId из запроса (устаревшее поле DTO). undefined/null — «не указан»:
	 * старый фронт присылает null при пустом селекте, это не ошибка.
	 */
	requestedSectionId: string | null | undefined;
	/** Модули курса (секции с диапазонами) */
	modules: readonly CourseModuleRange[];
}

/**
 * Модуль урока — только вычисленный по номеру. Ручного выбора нет нигде:
 *  - computed — номер урока попал в диапазон модуля;
 *  - pending  — у курса ещё нет диапазонов модулей (силлабус не заполнен): урок пока
 *               без модуля и получит его автоматически, когда админ задаст диапазоны
 *               (ReplaceModuleRangesUseCase пересчитывает модуль у всех уроков).
 */
export type LessonModuleDecision =
	{ mode: 'computed'; sectionId: string } | { mode: 'pending'; sectionId: null };

/**
 * Правило «урок → модуль» для записи урока.
 * @throws LessonOutsideModulesException — номер урока не входит ни в один модуль
 * @throws LessonModuleMismatchException — явно передан sectionId другого модуля
 */
export function decideLessonModule(input: LessonModuleInput): LessonModuleDecision {
	const { lessonNumber, requestedSectionId, modules } = input;

	// Диапазонов нет — выбирать не из чего: присланный sectionId (устаревшее поле) игнорируется
	if (modules.length === 0) {
		return { mode: 'pending', sectionId: null };
	}

	const module = resolveModule(lessonNumber, modules);
	if (!module) {
		throw new LessonOutsideModulesException(lessonNumber);
	}

	if (requestedSectionId && requestedSectionId !== module.sectionId) {
		throw new LessonModuleMismatchException(
			lessonNumber,
			formatModuleNumber(module.orderIndex),
		);
	}

	return { mode: 'computed', sectionId: module.sectionId };
}
