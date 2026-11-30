import { InMemoryCourseRepository } from '../__fixtures__/in-memory-course.repository';
import { CreateCourseUseCase } from '../use-cases/create-course.use-case';
import { UpdateCourseUseCase } from '../use-cases/update-course.use-case';
import {
	InvalidCoursePriceException,
	MAX_COURSE_PRICE_MINOR,
	assertCoursePrice,
} from './course-price';

describe('course price', () => {
	it.each([undefined, 0, 199_000, MAX_COURSE_PRICE_MINOR])('valid %s', (value) => {
		expect(() => assertCoursePrice(value)).not.toThrow();
	});

	const invalid = [-1, 0.5, MAX_COURSE_PRICE_MINOR + 1, null, '100', NaN, Infinity];
	it.each(invalid)('invalid %s', (value) => {
		expect(() => assertCoursePrice(value)).toThrow(InvalidCoursePriceException);
	});

	it('validates domain mutations and preserves omitted price', async () => {
		const repository = new InMemoryCourseRepository();
		const create = new CreateCourseUseCase(repository);
		const update = new UpdateCourseUseCase(repository);
		const input = {
			slug: 'demo',
			title: 'Demo',
			description: 'Demo',
			isPublished: false,
		};
		await expect(create.execute({ ...input, priceMinor: -1 })).rejects.toThrow(
			InvalidCoursePriceException,
		);
		const course = await create.execute({ ...input, priceMinor: 199_000 });
		await expect(update.execute(course.id, { priceMinor: 0.5 })).rejects.toThrow(
			InvalidCoursePriceException,
		);
		const updated = await update.execute(course.id, { title: 'New title' });
		expect(updated.priceMinor).toBe(199_000);
	});
});
