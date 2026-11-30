import { ForbiddenDomainError } from '@domain/shared/domain-exception';

import { type CourseListItem, courseStatusOf } from '../entities/course.entity';
import { CourseNotFoundException } from '../exceptions/course-not-found.exception';
import type { ICourseRepository } from '../repositories/course.repository.interface';

export class OwnCoursePurchaseException extends ForbiddenDomainError {
	public constructor() {
		super('Автору не требуется приобретать собственный курс.');
	}
}

/** Имитация покупки; вызывается только из явно включённого демонстрационного контура. */
export class AcquireDemoCourseUseCase {
	public constructor(private readonly repository: ICourseRepository) {}

	public async library(userId: string): Promise<CourseListItem[]> {
		return this.repository.listAccessibleCourses(userId);
	}

	public async execute(
		courseId: string,
		userId: string,
	): Promise<{ courseId: string; hasAccess: true }> {
		return this.repository.withCourseLock(courseId, async () => {
			const course = await this.repository.findCourseById(courseId);
			if (!course || !course.isPublished || courseStatusOf(course) !== 'PUBLISHED') {
				throw new CourseNotFoundException(courseId);
			}
			if (course.ownerId === userId) {
				throw new OwnCoursePurchaseException();
			}
			await this.repository.grantUserAccess(courseId, userId);
			return { courseId, hasAccess: true };
		});
	}
}
