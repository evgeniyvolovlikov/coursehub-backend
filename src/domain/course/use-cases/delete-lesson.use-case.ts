import { LessonNotFoundException } from '../exceptions/lesson-not-found.exception';
import { ICourseRepository } from '../repositories/course.repository.interface';

export class DeleteLessonUseCase {
	public constructor(private readonly courseRepository: ICourseRepository) {}

	public async execute(id: string): Promise<void> {
		const lesson = await this.courseRepository.findLessonById(id);
		if (!lesson) {
			throw new LessonNotFoundException(id);
		}
		await this.courseRepository.deleteLesson(id);
	}
}
