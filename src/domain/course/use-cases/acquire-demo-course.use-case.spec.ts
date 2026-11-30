import { InMemoryCourseRepository } from '../__fixtures__/in-memory-course.repository';
import { CourseNotFoundException } from '../exceptions/course-not-found.exception';
import {
	AcquireDemoCourseUseCase,
	OwnCoursePurchaseException,
} from './acquire-demo-course.use-case';

describe('AcquireDemoCourseUseCase', () => {
	let repository: InMemoryCourseRepository;
	let purchase: AcquireDemoCourseUseCase;

	beforeEach(() => {
		repository = new InMemoryCourseRepository();
		repository.addCourse('course').ownerId = 'author';
		purchase = new AcquireDemoCourseUseCase(repository);
	});

	it('выдаёт доступ только текущему студенту, повторная операция идемпотентна', async () => {
		expect(await purchase.execute('course', 'student')).toEqual({
			courseId: 'course',
			hasAccess: true,
		});
		await purchase.execute('course', 'student');
		expect(repository.access.size).toBe(1);
		const library = await purchase.library('student');
		expect(library).toEqual([expect.objectContaining({ id: 'course' })]);
		expect(await purchase.library('other')).toEqual([]);
	});

	it('не выдаёт доступ к отсутствующему и неопубликованному курсу', async () => {
		await expect(purchase.execute('missing', 'student')).rejects.toBeInstanceOf(
			CourseNotFoundException,
		);
		await repository.updateCourse('course', { isPublished: false });
		await expect(purchase.execute('course', 'student')).rejects.toBeInstanceOf(
			CourseNotFoundException,
		);
		expect(repository.access.size).toBe(0);
	});

	it('не приобретает собственный курс автора', async () => {
		await expect(purchase.execute('course', 'author')).rejects.toBeInstanceOf(
			OwnCoursePurchaseException,
		);
		expect(repository.access.size).toBe(0);
	});

	it('скрывает снятые с публикации курсы из библиотеки без удаления доступа', async () => {
		await purchase.execute('course', 'student');
		await repository.updateCourse('course', { isPublished: false });
		expect(await purchase.library('student')).toEqual([]);
		expect(repository.access.size).toBe(1);
	});
});
