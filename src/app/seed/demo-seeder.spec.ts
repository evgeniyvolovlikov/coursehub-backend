import { InMemoryCourseRepository } from '@domain/course/__fixtures__/in-memory-course.repository';

import { DEMO_COURSES, seedDemoCourses } from './demo-seeder';

// Санитайзер тянет jsdom (ESM); в этом тесте seed использует только Markdown.
jest.mock('@shared/utils/html-sanitizer.util', () => ({
	sanitizeHtml: (html: string): string => html,
}));

describe('seedDemoCourses', () => {
	it('создаёт опубликованный шаблон и черновик с вычисленными модулями', async () => {
		const repository = new InMemoryCourseRepository();
		const report = await seedDemoCourses(repository, 'admin');
		expect(report.created).toEqual(DEMO_COURSES.map((course) => course.slug));
		const published = await repository.listPublishedCourses();
		expect(published).toHaveLength(1);
		expect(published[0]).toMatchObject({
			slug: 'demo-project-management',
			title: 'Название вашего курса',
			priceMinor: 199_000,
		});
		expect(await repository.listOwnedCourses('admin')).toHaveLength(2);
		for (const course of repository.courses.values()) {
			const ranges = await repository.findModuleRanges(course.id);
			const lessons = await repository.findLessonNumbers(course.id);
			const definition = DEMO_COURSES.find((item) => item.slug === course.slug);
			expect(definition).toBeDefined();
			expect(course.isPublished).toBe(definition?.isPublished);
			const modules = definition?.modules ?? [];
			const lessonCount = modules.reduce((sum, module) => sum + module.lessons.length, 0);
			expect(ranges).toHaveLength(modules.length);
			expect(lessons).toHaveLength(lessonCount);
			for (const lesson of lessons) {
				const number = lesson.sequenceOrder;
				const expected = ranges.find(
					(range) => number >= range.lessonFrom && number <= range.lessonTo,
				);
				expect(expected).toBeDefined();
				expect(lesson.sectionId).toBe(expected?.sectionId);
			}
		}
	});

	it('не перезаписывает существующие курсы и повторно не создаёт уроки', async () => {
		const repository = new InMemoryCourseRepository();
		const existing = repository.addCourse('existing', 'demo-project-management');
		existing.title = 'Мои правки';
		const first = await seedDemoCourses(repository, 'admin');
		expect(first.skipped).toEqual(['demo-project-management']);
		const second = await seedDemoCourses(repository, 'admin');
		expect(second.created).toEqual([]);
		expect(second.skipped).toHaveLength(2);
		expect(repository.courses.get('existing')?.title).toBe('Мои правки');
		expect(repository.lessons.size).toBe(2);
	});
});
