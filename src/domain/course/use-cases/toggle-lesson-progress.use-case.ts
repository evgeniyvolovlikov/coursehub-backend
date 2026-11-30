import { CourseAccessDeniedException } from '../exceptions/course-access-denied.exception';
import { LessonNotFoundException } from '../exceptions/lesson-not-found.exception';
import type { ICourseRepository } from '../repositories/course.repository.interface';

export class ToggleLessonProgressUseCase {
	public constructor(private readonly courseRepository: ICourseRepository) {}

	public async execute(
		userId: string,
		lessonId: string,
		role?: string,
	): Promise<{ completed: boolean }> {
		const lesson = await this.courseRepository.findLessonById(lessonId, userId);
		if (!lesson) {
			throw new LessonNotFoundException(lessonId);
		}

		const isAdmin = role === 'ADMIN';
		const course = await this.courseRepository.findCourseById(lesson.courseId);
		if (!course || (!course.isPublished && !isAdmin)) {
			throw new LessonNotFoundException(lessonId);
		}

		if (!lesson.isFree && !isAdmin) {
			const hasAccess = await this.courseRepository.checkUserAccess(
				lesson.courseId,
				userId,
			);
			if (!hasAccess) {
				throw new CourseAccessDeniedException(course.slug);
			}
		}

		const completed = await this.courseRepository.toggleLessonProgress(userId, lessonId);
		return { completed };
	}
}
