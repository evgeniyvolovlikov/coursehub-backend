import { AuthenticationRequiredException } from '@domain/shared/domain-exception';
import type { UserRole } from '@domain/user/entities/user.entity';

import type { LessonDetailEntity } from '../entities/course.entity';
import { CourseAccessDeniedException } from '../exceptions/course-access-denied.exception';
import { LessonNotFoundException } from '../exceptions/lesson-not-found.exception';
import type { ICourseRepository } from '../repositories/course.repository.interface';

export class GetLessonDetailUseCase {
	public constructor(private readonly courseRepository: ICourseRepository) {}

	public async execute(
		courseSlug: string,
		lessonId: string,
		userId?: string,
		role?: UserRole,
	): Promise<LessonDetailEntity> {
		// Оба запроса независимы — выполняем параллельно
		const [course, lesson] = await Promise.all([
			this.courseRepository.findCourseBySlug(courseSlug),
			this.courseRepository.findLessonById(lessonId, userId),
		]);

		const isAdmin = role === 'ADMIN';
		const isOwner = userId !== undefined && course?.ownerId === userId;
		// Единый 404 для «нет урока», «урок из другого курса» и «курс не опубликован» —
		// не раскрываем, что именно не так
		if (
			!lesson ||
			!course ||
			lesson.courseId !== course.id ||
			(!course.isPublished && !isAdmin && !isOwner)
		) {
			throw new LessonNotFoundException(lessonId);
		}

		if (lesson.isFree || isAdmin || isOwner) {
			return lesson;
		}

		if (!userId) {
			// 401 (войдите), а не 403 — раньше гость получал «Доступ к курсу "Authentication required…" запрещён»
			throw new AuthenticationRequiredException();
		}

		const hasAccess = await this.courseRepository.checkUserAccess(course.id, userId);
		if (!hasAccess) {
			throw new CourseAccessDeniedException(course.slug);
		}
		return lesson;
	}
}
