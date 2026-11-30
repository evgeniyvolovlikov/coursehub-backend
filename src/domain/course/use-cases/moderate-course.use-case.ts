import { ConflictDomainError, ForbiddenDomainError } from '@domain/shared/domain-exception';
import type { UserRole } from '@domain/user/entities/user.entity';

import {
	type CourseEntity,
	type CourseListItem,
	type CourseStatus,
	courseStatusOf,
} from '../entities/course.entity';
import { CourseNotFoundException } from '../exceptions/course-not-found.exception';
import type { ICourseRepository } from '../repositories/course.repository.interface';

export const COURSE_MODERATION_ACTIONS = ['SUBMIT', 'WITHDRAW', 'APPROVE', 'REJECT'] as const;
export type CourseModerationAction = (typeof COURSE_MODERATION_ACTIONS)[number];

export class CourseModerationConflictException extends ConflictDomainError {
	public constructor() {
		super('Недопустимый переход статуса курса.');
	}
}

export class CourseModerationDeniedException extends ForbiddenDomainError {
	public constructor() {
		super('Недостаточно прав для изменения статуса курса.');
	}
}

/** Проверка прав, статуса и запись выполняются под блокировкой строки курса. */
export class ModerateCourseUseCase {
	public constructor(private readonly repository: ICourseRepository) {}

	public async pending(): Promise<CourseListItem[]> {
		return this.repository.listPendingCourses();
	}

	public async execute(
		courseId: string,
		action: CourseModerationAction,
		userId: string,
		role: UserRole,
	): Promise<CourseEntity> {
		return this.repository.withCourseLock(courseId, async () => {
			const course = await this.repository.findCourseById(courseId);
			if (!course || (role !== 'ADMIN' && course.ownerId !== userId)) {
				throw new CourseNotFoundException(courseId);
			}

			const current = courseStatusOf(course);
			let next: CourseStatus;
			switch (action) {
				case 'SUBMIT':
					if (course.ownerId !== userId) throw new CourseModerationDeniedException();
					if (current !== 'DRAFT' && current !== 'REJECTED') {
						throw new CourseModerationConflictException();
					}
					if ((await this.repository.findLessonNumbers(courseId)).length === 0) {
						throw new CourseModerationConflictException();
					}
					next = 'PENDING_REVIEW';
					break;
				case 'WITHDRAW':
					if (course.ownerId !== userId) throw new CourseModerationDeniedException();
					if (current !== 'PENDING_REVIEW')
						throw new CourseModerationConflictException();
					next = 'DRAFT';
					break;
				case 'APPROVE':
				case 'REJECT':
					if (role !== 'ADMIN') throw new CourseModerationDeniedException();
					if (current !== 'PENDING_REVIEW')
						throw new CourseModerationConflictException();
					next = action === 'APPROVE' ? 'PUBLISHED' : 'REJECTED';
					break;
			}
			return this.repository.updateCourse(courseId, {
				status: next,
				isPublished: next === 'PUBLISHED',
			});
		});
	}
}
