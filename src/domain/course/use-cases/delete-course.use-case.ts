import { CourseNotFoundException } from '../exceptions/course-not-found.exception';
import { ICourseRepository } from '../repositories/course.repository.interface';

export class DeleteCourseUseCase {
	public constructor(private readonly courseRepository: ICourseRepository) {}

	public async execute(id: string): Promise<void> {
		const existingCourse = await this.courseRepository.findCourseById(id);

		if (!existingCourse) {
			throw new CourseNotFoundException(id);
		}

		await this.courseRepository.deleteCourse(id);
	}
}
