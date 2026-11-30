import type { UserRole } from '@domain/user/entities/user.entity';

import type { CourseProgressEntity } from '../entities/course.entity';
import { CourseNotFoundException } from '../exceptions/course-not-found.exception';
import type { ICourseRepository } from '../repositories/course.repository.interface';

const PERCENT = 100;

export class GetCourseProgressUseCase {
	public constructor(private readonly courseRepository: ICourseRepository) {}

	public async execute(
		courseSlug: string,
		userId: string,
		role?: UserRole,
	): Promise<CourseProgressEntity> {
		const course = await this.courseRepository.findCourseBySlug(courseSlug);
		// Раньше прогресс отдавался по любому курсу, включая неопубликованные:
		// любой залогиненный пользователь узнавал название и объём скрытого курса
		if (!course || (!course.isPublished && role !== 'ADMIN')) {
			throw new CourseNotFoundException(courseSlug);
		}

		const { total, completed } = await this.courseRepository.countLessonProgress(
			course.id,
			userId,
		);

		return {
			courseId: course.id,
			courseSlug: course.slug,
			courseTitle: course.title,
			totalLessons: total,
			completedLessons: completed,
			percentage: total > 0 ? Math.round((completed / total) * PERCENT) : 0,
		};
	}
}
