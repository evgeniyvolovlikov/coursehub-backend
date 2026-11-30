import type { CourseEntity } from '../entities/course.entity';
import { CourseAlreadyExistsException } from '../exceptions/course-already-exists.exception';
import type { ICourseRepository } from '../repositories/course.repository.interface';
import { assertCoursePrice } from '../utils/course-price';

export class CreateCourseUseCase {
	public constructor(private readonly courseRepository: ICourseRepository) {}

	public async execute(
		data: Omit<CourseEntity, 'id' | 'createdAt' | 'updatedAt'>,
	): Promise<CourseEntity> {
		assertCoursePrice(data.priceMinor);
		const existingCourse = await this.courseRepository.findCourseBySlug(data.slug);
		if (existingCourse) {
			throw new CourseAlreadyExistsException(data.slug);
		}

		return this.courseRepository.createCourse(data);
	}
}
