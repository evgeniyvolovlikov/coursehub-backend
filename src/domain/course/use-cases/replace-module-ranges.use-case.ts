import {
	InvalidModuleRangesException,
	type ModuleRange,
	findModuleRangeProblems,
	formatModuleNumber,
	resolveModule,
} from '@domain/shared/curriculum';

import type {
	CourseModuleRange,
	LessonModuleAssignment,
	ModuleRangeInput,
	ReplaceModuleRangesResult,
} from '../entities/course.entity';
import { CourseNotFoundException } from '../exceptions/course-not-found.exception';
import { CourseSectionNotFoundException } from '../exceptions/course-section-not-found.exception';
import type { ICourseRepository } from '../repositories/course.repository.interface';

/**
 * Полная замена диапазонов модулей курса (PUT): секции из списка становятся модулями
 * с указанными диапазонами, остальные перестают быть модулями. В той же транзакции
 * каждый урок получает модуль, вычисленный по его номеру.
 *
 * Почему целиком, а не PATCH одной секции: сдвиг границы между 02 и 03 — это правка двух
 * диапазонов сразу, а промежуточное состояние (дыра или пересечение) недопустимо.
 */
export class ReplaceModuleRangesUseCase {
	public constructor(private readonly courseRepository: ICourseRepository) {}

	public async execute(
		courseId: string,
		ranges: readonly ModuleRangeInput[],
	): Promise<ReplaceModuleRangesResult> {
		const course = await this.courseRepository.findCourseById(courseId);
		if (!course) {
			throw new CourseNotFoundException(courseId);
		}

		const [sections, lessons] = await Promise.all([
			this.courseRepository.findSectionsByCourseId(courseId),
			this.courseRepository.findLessonNumbers(courseId),
		]);
		const sectionsById = new Map(sections.map((section) => [section.id, section]));

		const problems: string[] = [];
		const modules: CourseModuleRange[] = [];
		const seen = new Set<string>();

		for (const range of ranges) {
			const section = sectionsById.get(range.sectionId);
			if (!section) {
				// Секция другого курса или несуществующая — 404, как в остальных операциях с секциями
				throw new CourseSectionNotFoundException(range.sectionId);
			}
			if (seen.has(range.sectionId)) {
				problems.push(
					`Модуль ${formatModuleNumber(section.orderIndex)} «${section.title}» указан дважды.`,
				);
				continue;
			}
			seen.add(range.sectionId);
			modules.push({
				sectionId: section.id,
				title: section.title,
				orderIndex: section.orderIndex,
				lessonFrom: range.lessonFrom,
				lessonTo: range.lessonTo,
			});
		}

		const numbers = lessons.map((lesson) => lesson.sequenceOrder);
		const unnumbered = numbers.filter((n) => n < 1).sort((a, b) => a - b);
		if (unnumbered.length > 0) {
			problems.push(
				`Уроки с номерами ${[...new Set(unnumbered)].join(', ')} не могут входить в модуль: ` +
					'сквозная нумерация уроков начинается с 1.',
			);
		}

		const rangeShapes: ModuleRange[] = modules;
		problems.push(
			...findModuleRangeProblems(rangeShapes, {
				...(numbers.length > 0 && { coverUpTo: Math.max(...numbers) }),
			}),
		);

		if (problems.length > 0) {
			throw new InvalidModuleRangesException(problems);
		}

		// После валидации у каждого урока ровно один модуль
		const assignments: LessonModuleAssignment[] = [];
		let lessonsReassigned = 0;
		for (const lesson of lessons) {
			const module = resolveModule(lesson.sequenceOrder, modules);
			if (!module) {
				// Недостижимо после findModuleRangeProblems с coverUpTo — страховка инварианта
				throw new InvalidModuleRangesException([
					`Урок ${lesson.sequenceOrder} не входит ни в один модуль.`,
				]);
			}
			assignments.push({ lessonId: lesson.id, sectionId: module.sectionId });
			if (lesson.sectionId !== module.sectionId) lessonsReassigned++;
		}

		await this.courseRepository.replaceModuleRanges(
			courseId,
			modules.map(({ sectionId, lessonFrom, lessonTo }) => ({
				sectionId,
				lessonFrom,
				lessonTo,
			})),
			assignments,
		);

		return {
			modules: [...modules].sort((a, b) => a.lessonFrom - b.lessonFrom),
			lessonsReassigned,
		};
	}
}
