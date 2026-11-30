import { InMemoryCourseRepository } from '../__fixtures__/in-memory-course.repository';
import { CourseNotFoundException } from '../exceptions/course-not-found.exception';
import { CourseSectionNotFoundException } from '../exceptions/course-section-not-found.exception';
import { LessonNotFoundException } from '../exceptions/lesson-not-found.exception';
import { ListCoursesUseCase } from '../use-cases/list-courses.use-case';
import {
	CourseManagementDeniedException,
	CourseManagementPolicy,
} from './course-management.policy';

describe('CourseManagementPolicy', () => {
	let repository: InMemoryCourseRepository;
	let policy: CourseManagementPolicy;

	beforeEach(() => {
		repository = new InMemoryCourseRepository();
		const draft = repository.addCourse('draft');
		draft.ownerId = 'author';
		draft.isPublished = false;
		const published = repository.addCourse('published');
		published.ownerId = 'author';
		const foreign = repository.addCourse('foreign');
		foreign.ownerId = 'other';
		foreign.isPublished = false;
		repository.addCourse('legacy');
		repository.addSection('draft', 'section', 1);
		repository.addLesson('draft', 1, 'section', 'lesson');
		policy = new CourseManagementPolicy(repository);
	});

	it('allows the owner to manage a draft and its nested resources', async () => {
		await expect(policy.assertCourse('draft', 'author', 'USER')).resolves.toBeUndefined();
		await expect(
			policy.assertSection('section', 'author', 'USER'),
		).resolves.toBeUndefined();
		await expect(policy.assertLesson('lesson', 'author', 'USER')).resolves.toBeUndefined();
	});

	it('hides resources from a different author', async () => {
		await expect(policy.assertCourse('draft', 'other', 'USER')).rejects.toBeInstanceOf(
			CourseNotFoundException,
		);
		await expect(policy.assertSection('section', 'other', 'USER')).rejects.toBeInstanceOf(
			CourseSectionNotFoundException,
		);
		await expect(policy.assertLesson('lesson', 'other', 'USER')).rejects.toBeInstanceOf(
			LessonNotFoundException,
		);
	});

	it('does not assign ownership of legacy courses and blocks author publication', async () => {
		await expect(policy.assertCourse('legacy', 'author', 'USER')).rejects.toBeInstanceOf(
			CourseNotFoundException,
		);
		await expect(policy.assertCourse('published', 'author', 'USER')).rejects.toBeInstanceOf(
			CourseManagementDeniedException,
		);
		expect(() => policy.assertPublication(true, 'USER')).toThrow(
			CourseManagementDeniedException,
		);
		expect(() => policy.assertPublication(false, 'USER')).not.toThrow();
	});

	it('preserves administrator access', async () => {
		await expect(policy.assertCourse('legacy', 'admin', 'ADMIN')).resolves.toBeUndefined();
		await expect(
			policy.assertCourse('published', 'admin', 'ADMIN'),
		).resolves.toBeUndefined();
		expect(() => policy.assertPublication(true, 'ADMIN')).not.toThrow();
	});

	it('returns only published courses in the catalog and only own courses in the studio', async () => {
		const catalog = new ListCoursesUseCase(repository);
		expect((await catalog.published()).map((course) => course.id)).toEqual([
			'legacy',
			'published',
		]);
		expect((await catalog.owned('author')).map((course) => course.id)).toEqual([
			'draft',
			'published',
		]);
	});
});
