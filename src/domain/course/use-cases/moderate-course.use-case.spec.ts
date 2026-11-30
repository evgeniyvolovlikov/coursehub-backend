import { InMemoryCourseRepository } from '../__fixtures__/in-memory-course.repository';
import type { CourseEntity } from '../entities/course.entity';
import { CourseNotFoundException } from '../exceptions/course-not-found.exception';
import {
	CourseManagementDeniedException,
	CourseManagementPolicy,
} from '../utils/course-management.policy';
import {
	CourseModerationConflictException,
	CourseModerationDeniedException,
	ModerateCourseUseCase,
} from './moderate-course.use-case';

describe('ModerateCourseUseCase', () => {
	let repository: InMemoryCourseRepository;
	let moderation: ModerateCourseUseCase;

	beforeEach(() => {
		repository = new InMemoryCourseRepository();
		const course = repository.addCourse('course');
		course.isPublished = false;
		course.ownerId = 'author';
		repository.addLesson(course.id, 1);
		moderation = new ModerateCourseUseCase(repository);
	});

	it('автор отправляет, админ отклоняет, автор исправляет и повторно отправляет', async () => {
		const submit = (): Promise<CourseEntity> =>
			moderation.execute('course', 'SUBMIT', 'author', 'USER');
		expect(await submit()).toMatchObject({ status: 'PENDING_REVIEW', isPublished: false });
		expect(await moderation.pending()).toHaveLength(1);
		expect(await repository.listPublishedCourses()).toEqual([]);
		await expect(
			new CourseManagementPolicy(repository).assertCourse('course', 'author', 'USER'),
		).rejects.toBeInstanceOf(CourseManagementDeniedException);
		expect(await moderation.execute('course', 'REJECT', 'admin', 'ADMIN')).toMatchObject({
			status: 'REJECTED',
			isPublished: false,
		});
		await expect(
			new CourseManagementPolicy(repository).assertCourse('course', 'author', 'USER'),
		).resolves.toBeUndefined();
		await submit();
		expect(await moderation.execute('course', 'APPROVE', 'admin', 'ADMIN')).toMatchObject({
			status: 'PUBLISHED',
			isPublished: true,
		});
		expect(await moderation.pending()).toEqual([]);
		expect(await repository.listPublishedCourses()).toHaveLength(1);
	});

	it('не разрешает чужой курс, самостоятельное одобрение и неверные переходы', async () => {
		await expect(
			moderation.execute('course', 'SUBMIT', 'other', 'USER'),
		).rejects.toBeInstanceOf(CourseNotFoundException);
		await expect(
			moderation.execute('course', 'APPROVE', 'admin', 'ADMIN'),
		).rejects.toBeInstanceOf(CourseModerationConflictException);
		await moderation.execute('course', 'SUBMIT', 'author', 'USER');
		await expect(
			moderation.execute('course', 'APPROVE', 'author', 'USER'),
		).rejects.toBeInstanceOf(CourseModerationDeniedException);
		expect(await moderation.execute('course', 'WITHDRAW', 'author', 'USER')).toMatchObject({
			status: 'DRAFT',
			isPublished: false,
		});
	});

	it('не отправляет пустой курс', async () => {
		repository.lessons.clear();
		await expect(
			moderation.execute('course', 'SUBMIT', 'author', 'USER'),
		).rejects.toBeInstanceOf(CourseModerationConflictException);
	});
});
