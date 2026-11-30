import type { UserRole } from '@domain/user/entities/user.entity';

import type {
	CourseSkeletonEntity,
	CourseSkeletonLessonEntity,
} from '../entities/course.entity';
import { CourseNotFoundException } from '../exceptions/course-not-found.exception';
import type { ICourseRepository } from '../repositories/course.repository.interface';

// Без доступа структура курса видна (для витрины), но содержимое платных уроков — нет
const hidePaidContent = (lesson: CourseSkeletonLessonEntity): CourseSkeletonLessonEntity =>
	lesson.isFree ? lesson : { ...lesson, block: null };

export class GetCourseSkeletonUseCase {
	public constructor(private readonly courseRepository: ICourseRepository) {}

	public async execute(
		slug: string,
		userId?: string,
		role?: UserRole,
	): Promise<CourseSkeletonEntity> {
		const course = await this.courseRepository.findCourseSkeletonBySlug(slug, userId);
		const isAdmin = role === 'ADMIN';
		const isOwner = userId !== undefined && course?.ownerId === userId;

		if (!course || (!course.isPublished && !isAdmin && !isOwner)) {
			throw new CourseNotFoundException(slug);
		}

		if (isAdmin || isOwner) return course;

		const { ownerId: _ownerId, ...publicCourse } = course;
		const hasAccess =
			userId !== undefined &&
			(await this.courseRepository.checkUserAccess(course.id, userId));
		if (hasAccess) return publicCourse;

		// Одно правило для обоих списков: иначе платный урок без секции утёк бы целиком
		return {
			...publicCourse,
			sections: course.sections.map((section) => ({
				...section,
				lessons: section.lessons.map(hidePaidContent),
			})),
			unsectionedLessons: course.unsectionedLessons.map(hidePaidContent),
		};
	}
}
