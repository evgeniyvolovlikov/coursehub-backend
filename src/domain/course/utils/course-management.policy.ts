import { ForbiddenDomainError } from '@domain/shared/domain-exception';
import type { UserRole } from '@domain/user/entities/user.entity';

import { courseStatusOf } from '../entities/course.entity';
import { CourseNotFoundException } from '../exceptions/course-not-found.exception';
import { CourseSectionNotFoundException } from '../exceptions/course-section-not-found.exception';
import { LessonNotFoundException } from '../exceptions/lesson-not-found.exception';
import type { ICourseRepository } from '../repositories/course.repository.interface';

export class CourseManagementDeniedException extends ForbiddenDomainError {
	public constructor() {
		super('Курс на модерации или опубликованный курс может изменять только администратор.');
	}
}

/** Единая проверка прав на курс и его вложенные ресурсы. */
export class CourseManagementPolicy {
	public constructor(private readonly repository: ICourseRepository) {}

	public assertPublication(isPublished: boolean | undefined, role: UserRole): void {
		if (isPublished === true && role !== 'ADMIN') {
			throw new CourseManagementDeniedException();
		}
	}

	public async assertCourse(courseId: string, userId: string, role: UserRole): Promise<void> {
		if (role === 'ADMIN') return;
		await this.assertOwnedDraft(
			courseId,
			userId,
			() => new CourseNotFoundException(courseId),
		);
	}

	public async assertSection(
		sectionId: string,
		userId: string,
		role: UserRole,
	): Promise<void> {
		if (role === 'ADMIN') return;
		const section = await this.repository.findSectionById(sectionId);
		if (!section) throw new CourseSectionNotFoundException(sectionId);
		await this.assertOwnedDraft(
			section.courseId,
			userId,
			() => new CourseSectionNotFoundException(sectionId),
		);
	}

	public async assertLesson(lessonId: string, userId: string, role: UserRole): Promise<void> {
		if (role === 'ADMIN') return;
		const lesson = await this.repository.findLessonById(lessonId);
		if (!lesson) throw new LessonNotFoundException(lessonId);
		await this.assertOwnedDraft(
			lesson.courseId,
			userId,
			() => new LessonNotFoundException(lessonId),
		);
	}

	public async manageCourse<T>(
		courseId: string,
		userId: string,
		role: UserRole,
		work: () => Promise<T>,
	): Promise<T> {
		return this.repository.withCourseLock(courseId, async () => {
			await this.assertCourse(courseId, userId, role);
			return work();
		});
	}

	public async manageSection<T>(
		sectionId: string,
		userId: string,
		role: UserRole,
		work: () => Promise<T>,
	): Promise<T> {
		const section = await this.repository.findSectionById(sectionId);
		if (!section) throw new CourseSectionNotFoundException(sectionId);
		return this.repository.withCourseLock(section.courseId, async () => {
			await this.assertSection(sectionId, userId, role);
			return work();
		});
	}

	public async manageLesson<T>(
		lessonId: string,
		userId: string,
		role: UserRole,
		work: () => Promise<T>,
	): Promise<T> {
		const lesson = await this.repository.findLessonById(lessonId);
		if (!lesson) throw new LessonNotFoundException(lessonId);
		return this.repository.withCourseLock(lesson.courseId, async () => {
			await this.assertLesson(lessonId, userId, role);
			return work();
		});
	}

	private async assertOwnedDraft(
		courseId: string,
		userId: string,
		notFound: () => Error,
	): Promise<void> {
		const course = await this.repository.findCourseById(courseId);
		if (!course || course.ownerId !== userId) throw notFound();
		const status = courseStatusOf(course);
		if (status === 'PUBLISHED' || status === 'PENDING_REVIEW') {
			throw new CourseManagementDeniedException();
		}
	}
}
