import { SYLLABUS_MODULES, SYLLABUS_TOTAL_LESSONS } from '@domain/shared/curriculum/syllabus';

import { InMemoryCourseRepository } from './in-memory-course.repository';

export const COURSE_ID = 'course-regression';

/** id секции модуля по номеру: 2 → «module-02» */
export const moduleId = (orderIndex: number): string =>
	`module-${String(orderIndex).padStart(2, '0')}`;

export interface SyllabusCourseOptions {
	/** Задать ли секциям диапазоны силлабуса (иначе — курс в legacy-режиме) */
	withRanges?: boolean;
	/** Номера созданных уроков (по умолчанию 1..6) */
	lessons?: readonly number[];
	/** Привязать уроки к модулям по силлабусу (иначе sectionId = null) */
	assignModules?: boolean;
}

/** Синтетический курс: три секции-модуля и шесть уроков */
export function createSyllabusCourse(
	options: SyllabusCourseOptions = {},
): InMemoryCourseRepository {
	const { withRanges = true, assignModules = withRanges } = options;
	const lessons =
		options.lessons ?? Array.from({ length: SYLLABUS_TOTAL_LESSONS }, (_, i) => i + 1);

	const repo = new InMemoryCourseRepository();
	repo.addCourse(COURSE_ID, 'regression-course');

	for (const module of SYLLABUS_MODULES) {
		repo.addSection(
			COURSE_ID,
			moduleId(module.orderIndex),
			module.orderIndex,
			withRanges ? { lessonFrom: module.lessonFrom, lessonTo: module.lessonTo } : null,
		);
	}

	for (const number of lessons) {
		const module = SYLLABUS_MODULES.find(
			(m) => number >= m.lessonFrom && number <= m.lessonTo,
		);
		repo.addLesson(
			COURSE_ID,
			number,
			assignModules && module ? moduleId(module.orderIndex) : null,
		);
	}

	return repo;
}
