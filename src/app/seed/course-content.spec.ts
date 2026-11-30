import type { ArticleEntity } from '@domain/article/entities/article.entity';
import type { LessonDetailEntity } from '@domain/course/entities/course.entity';

import { InMemorySeedWorld } from './__fixtures__/in-memory-seed-world';
import {
	type CourseContent,
	CourseContentError,
	leadOf,
	parseCourseContent,
	readingMinutes,
} from './course-content';
import { SyllabusSeeder } from './syllabus-seeder';

// Санитайзер тянет jsdom (ESM), который Jest не загружает; Markdown он не меняет
jest.mock('@shared/utils/html-sanitizer.util', () => ({
	sanitizeHtml: (html: string): string => html,
}));

const OPTIONS = { courseSlug: 'regression-course' };

const LESSON_3 = {
	description: 'Декомпозиция: разделение задачи на простые шаги.',
	markdown: 'Декомпозиция — разделение задачи.\n\n## Пример\n\nТекст.',
};
const ARTICLE_TEXT = '## Зачем\n\nПервый абзац **подводки**.\n\nДальше текст статьи.';

const content = (): CourseContent =>
	parseCourseContent({
		lessons: { '3': LESSON_3 },
		articles: { 'Гл-01': ARTICLE_TEXT },
	});

async function seededWorld(): Promise<{ world: InMemorySeedWorld; courseId: string }> {
	const world = new InMemorySeedWorld();
	const report = await new SyllabusSeeder(world.repositories, content()).seed(OPTIONS);
	return { world, courseId: report.course.id };
}

async function lesson3(
	world: InMemorySeedWorld,
	courseId: string,
): Promise<LessonDetailEntity> {
	const id = await world.courses.findLessonIdByNumber(courseId, 3);
	if (!id) throw new Error('урок 3 не создан');
	const lesson = await world.courses.findLessonById(id);
	if (!lesson) throw new Error('урок 3 не найден');
	return lesson;
}

async function glossary01(world: InMemorySeedWorld): Promise<ArticleEntity> {
	const article = await world.articles.findByCode({ kind: 'GLOSSARY', kindNumber: 1 });
	if (!article) throw new Error('статья Гл-01 не создана');
	return article;
}

describe('Импорт стартовых текстов в seed', () => {
	it('заполняет описание и текст урока, модуль остаётся вычисленным по номеру', async () => {
		const { world, courseId } = await seededWorld();
		const lesson = await lesson3(world, courseId);

		expect(lesson.description).toBe(LESSON_3.description);
		expect(lesson.block).toEqual({
			type: 'TEXT',
			data: { format: 'MARKDOWN', content: LESSON_3.markdown },
		});
		expect(lesson.sectionId).not.toBeNull();
	});

	it('публикует черновик статьи с текстом, подводкой и временем чтения', async () => {
		const { world } = await seededWorld();
		const article = await glossary01(world);

		expect(article.status).toBe('PUBLISHED');
		expect(article.blocks).toEqual([
			{ type: 'TEXT', data: { format: 'MARKDOWN', content: ARTICLE_TEXT } },
		]);
		expect(article.leadText).toBe('Первый абзац подводки.');
		expect(article.seo.description).toBe('Первый абзац подводки.');
	});

	it('статьи без текста остаются черновиками', async () => {
		const { world } = await seededWorld();
		const other = await world.articles.findByCode({ kind: 'GLOSSARY', kindNumber: 2 });

		expect(other?.status).toBe('DRAFT');
	});

	it('не перезаписывает урок и статью, изменённые в админке', async () => {
		const { world, courseId } = await seededWorld();
		const lesson = await lesson3(world, courseId);
		await world.courses.updateLesson(lesson.id, { description: 'Правка админа' });
		const article = await glossary01(world);
		await world.articles.update(article.id, { status: 'DRAFT', leadText: 'Снято админом' });

		const report = await new SyllabusSeeder(world.repositories, content()).seed(OPTIONS);

		expect(report.content).toEqual({ lessonsFilled: 0, articlesPublished: [] });
		expect((await lesson3(world, courseId)).description).toBe('Правка админа');
		const after = await glossary01(world);
		expect(after.status).toBe('DRAFT');
		expect(after.leadText).toBe('Снято админом');
	});

	it('--overwrite-lessons перезаписывает текст указанных уроков, остальные не трогает', async () => {
		const { world, courseId } = await seededWorld();
		const lesson = await lesson3(world, courseId);
		await world.courses.updateLesson(lesson.id, {
			description: 'Старый шаблон',
			block: { type: 'TEXT', data: { format: 'MARKDOWN', content: '# Шаблон' } },
		});

		const skipped = await new SyllabusSeeder(world.repositories, content()).seed({
			...OPTIONS,
			overwriteLessons: new Set([1]),
		});
		expect(skipped.content?.lessonsFilled).toBe(0);
		expect((await lesson3(world, courseId)).description).toBe('Старый шаблон');

		const forced = await new SyllabusSeeder(world.repositories, content()).seed({
			...OPTIONS,
			overwriteLessons: 'all',
		});
		const after = await lesson3(world, courseId);
		expect(forced.content?.lessonsFilled).toBe(1);
		expect(after.description).toBe(LESSON_3.description);
		expect(after.block).toEqual({
			type: 'TEXT',
			data: { format: 'MARKDOWN', content: LESSON_3.markdown },
		});
	});

	it('без файла с текстами seed работает как раньше', async () => {
		const world = new InMemorySeedWorld();
		const report = await new SyllabusSeeder(world.repositories).seed(OPTIONS);

		expect(report.content).toBeNull();
		expect((await glossary01(world)).status).toBe('DRAFT');
	});
});

describe('Администратор в seed', () => {
	it('админов нет — создаётся админ без способа входа и почты', async () => {
		const world = new InMemorySeedWorld();
		const report = await new SyllabusSeeder(world.repositories).seed(OPTIONS);

		expect(report.admin.created).toBe(true);
		const admin = world.users.users.get(report.admin.id);
		expect(admin?.role).toBe('ADMIN');
		expect(admin).not.toHaveProperty('email');
	});

	it('админ уже есть — повторный seed его не дублирует', async () => {
		const world = new InMemorySeedWorld();
		const first = await new SyllabusSeeder(world.repositories).seed(OPTIONS);
		const second = await new SyllabusSeeder(world.repositories).seed(OPTIONS);

		expect(second.admin).toEqual({ id: first.admin.id, created: false });
		expect(world.users.users.size).toBe(1);
	});
});

describe('parseCourseContent', () => {
	it('собирает все ошибки сразу', () => {
		const parse = (): CourseContent =>
			parseCourseContent({
				lessons: { '0': {}, '5': { videoUrl: 'http://example.com/a.mp4' } },
				articles: { 'Xx-01': 'текст', 'Гл-02': '' },
			});

		expect(parse).toThrow(CourseContentError);
		expect(parse).toThrow(/lessons\.0/);
		expect(parse).toThrow(/lessons\.5\.videoUrl/);
		expect(parse).toThrow(/articles\.Xx-01/);
		expect(parse).toThrow(/articles\.Гл-02/);
	});

	it('отклоняет файл без lessons и articles', () => {
		expect(() => parseCourseContent({ lessons: {} })).toThrow(CourseContentError);
	});
});

describe('leadOf и readingMinutes', () => {
	it('подводка — первый абзац без заголовков, кода и разметки', () => {
		expect(
			leadOf(
				'# Заголовок\n\n```ts\nx\n```\n\nТекст со [ссылкой](https://a.b) и `кодом`.',
			),
		).toBe('Текст со ссылкой и кодом.');
	});

	it('время чтения не меньше минуты', () => {
		expect(readingMinutes('два слова')).toBe(1);
		expect(readingMinutes('слово '.repeat(361))).toBe(3);
	});
});
