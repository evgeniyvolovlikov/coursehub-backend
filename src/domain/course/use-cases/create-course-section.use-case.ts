import type { CourseSectionEntity } from '../entities/course.entity';
import { CourseNotFoundException } from '../exceptions/course-not-found.exception';
import { CourseSectionAlreadyExistsException } from '../exceptions/course-section-already-exists.exception';
import type { ICourseRepository } from '../repositories/course.repository.interface';

export class CreateCourseSectionUseCase {
	public constructor(private readonly courseRepository: ICourseRepository) {}

	public async execute(
		courseId: string,
		data: { title: string; slug: string; orderIndex?: number },
	): Promise<CourseSectionEntity> {
		const course = await this.courseRepository.findCourseById(courseId);
		if (!course) {
			throw new CourseNotFoundException(courseId);
		}

		const existing = await this.courseRepository.findSectionByCourseIdAndSlug(
			courseId,
			data.slug,
		);
		if (existing) {
			throw new CourseSectionAlreadyExistsException(data.slug);
		}

		// Новая секция ещё не модуль: диапазон назначается через замену диапазонов модулей
		return this.courseRepository.createSection({
			courseId,
			title: data.title,
			slug: data.slug,
			orderIndex: data.orderIndex ?? 0,
			lessonFrom: null,
			lessonTo: null,
		});
	}
}
