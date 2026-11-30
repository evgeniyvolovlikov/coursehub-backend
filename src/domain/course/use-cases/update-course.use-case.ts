import type { CourseEntity } from '../entities/course.entity';
import { CourseAlreadyExistsException } from '../exceptions/course-already-exists.exception';
import { CourseNotFoundException } from '../exceptions/course-not-found.exception';
import { ICourseRepository } from '../repositories/course.repository.interface';
import { assertCoursePrice } from '../utils/course-price';

export class UpdateCourseUseCase {
	public constructor(private readonly courseRepository: ICourseRepository) {}

	public async execute(
		id: string,
		data: Partial<Omit<CourseEntity, 'id' | 'createdAt' | 'updatedAt'>>,
	): Promise<CourseEntity> {
		assertCoursePrice(data.priceMinor);
		const existingCourse = await this.courseRepository.findCourseById(id);
		if (!existingCourse) {
			throw new CourseNotFoundException(id);
		}

		if (data.slug && data.slug !== existingCourse.slug) {
			const taken = await this.courseRepository.findCourseBySlug(data.slug);
			if (taken) {
				throw new CourseAlreadyExistsException(data.slug);
			}
		}

		return this.courseRepository.updateCourse(id, data);
	}
}
