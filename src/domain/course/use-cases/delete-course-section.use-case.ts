import { CourseSectionIsModuleException } from '../exceptions/course-section-is-module.exception';
import { CourseSectionNotFoundException } from '../exceptions/course-section-not-found.exception';
import type { ICourseRepository } from '../repositories/course.repository.interface';

export class DeleteCourseSectionUseCase {
	public constructor(private readonly courseRepository: ICourseRepository) {}

	public async execute(id: string): Promise<void> {
		const section = await this.courseRepository.findSectionById(id);
		if (!section) {
			throw new CourseSectionNotFoundException(id);
		}

		// Удаление модуля оставило бы его уроки без модуля и дыру в диапазонах
		if (section.lessonFrom !== null && section.lessonTo !== null) {
			throw new CourseSectionIsModuleException(
				section.title,
				section.orderIndex,
				section.lessonFrom,
				section.lessonTo,
			);
		}

		await this.courseRepository.deleteSection(id);
	}
}
