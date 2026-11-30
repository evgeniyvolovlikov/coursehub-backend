import {
	SYLLABUS_LESSON_ARTICLE_CODES,
	SYLLABUS_TOTAL_ARTICLES,
	SYLLABUS_TOTAL_LESSONS,
} from '@domain/shared/curriculum/syllabus';

import {
	COURSE,
	InMemoryCurriculumRepository,
	articleId,
	lessonId,
} from '../__fixtures__/in-memory-curriculum.repository';
import {
	CodedArticleRequiresLessonException,
	CurriculumArticleNotFoundException,
	CurriculumCourseNotFoundException,
	CurriculumLessonNotFoundException,
	LessonsFromDifferentCoursesException,
	LessonsNotFoundException,
} from '../exceptions/curriculum.exceptions';
import { GetArticleCurriculumUseCase } from './get-article-curriculum.use-case';
import { GetCourseArticleCatalogUseCase } from './get-course-article-catalog.use-case';
import { GetCourseArticleCoverageUseCase } from './get-course-article-coverage.use-case';
import { GetCourseLessonArticlesUseCase } from './get-course-lesson-articles.use-case';
import { GetLessonPanelArticlesUseCase } from './get-lesson-panel-articles.use-case';
import { SetArticleLessonsUseCase } from './set-article-lessons.use-case';

const GL_01 = articleId('Гл-01');
const ZD_01 = articleId('Зд-01');

/** Первый урок силлабуса без своих статей: панель покажет статьи модуля */
function lessonWithoutArticles(): number {
	for (let n = 1; n <= SYLLABUS_TOTAL_LESSONS; n++) {
		if ((SYLLABUS_LESSON_ARTICLE_CODES[n] ?? []).length === 0) return n;
	}
	throw new Error('В силлабусе нет урока без статей');
}

/** Опубликован только Гл-01, остальные статьи — черновики */
const onlyGl01Published = (): InMemoryCurriculumRepository =>
	InMemoryCurriculumRepository.syllabus({
		statusOf: (article) => (article.code === 'Гл-01' ? 'PUBLISHED' : 'DRAFT'),
	});

describe('видимость курса', () => {
	it.each([
		['GetCourseArticleCatalogUseCase', GetCourseArticleCatalogUseCase],
		['GetCourseArticleCoverageUseCase', GetCourseArticleCoverageUseCase],
	])('%s: неизвестный курс и черновик для студента → 404', async (_, UseCase) => {
		const draft = InMemoryCurriculumRepository.syllabus({ course: { isPublished: false } });
		await expect(new UseCase(draft).execute('nope', true)).rejects.toBeInstanceOf(
			CurriculumCourseNotFoundException,
		);
		await expect(new UseCase(draft).execute(COURSE.slug, false)).rejects.toBeInstanceOf(
			CurriculumCourseNotFoundException,
		);
		await expect(new UseCase(draft).execute(COURSE.slug, true)).resolves.toBeDefined();
	});
});

describe('GetLessonPanelArticlesUseCase', () => {
	const panel = new GetLessonPanelArticlesUseCase(InMemoryCurriculumRepository.syllabus());

	it('урок 3: статьи «Гл-01 · Зд-01» из колонки силлабуса', async () => {
		const result = await panel.execute(COURSE.slug, lessonId(3), false);
		expect(result.scope).toBe('lesson');
		expect(result.items.map((item) => item.code)).toEqual(['Гл-01', 'Зд-01']);
		expect(result.module).not.toBeNull();
	});

	it('урок без статей → статьи его модуля', async () => {
		const result = await panel.execute(
			COURSE.slug,
			lessonId(lessonWithoutArticles()),
			false,
		);
		expect(result.scope).toBe('module');
		const module = result.module;
		for (const item of result.items) {
			expect(
				item.lessons.some(
					(n) => module !== null && n >= module.lessonFrom && n <= module.lessonTo,
				),
			).toBe(true);
		}
	});

	it('черновики студент не видит, админ видит', async () => {
		const repo = onlyGl01Published();
		const useCase = new GetLessonPanelArticlesUseCase(repo);
		const student = await useCase.execute(COURSE.slug, lessonId(3), false);
		const admin = await useCase.execute(COURSE.slug, lessonId(3), true);
		expect(student.items.map((item) => item.code)).toEqual(['Гл-01']);
		expect(admin.items.map((item) => item.code)).toEqual(['Гл-01', 'Зд-01']);
	});

	it('неизвестный урок → 404', async () => {
		await expect(panel.execute(COURSE.slug, 'nope', false)).rejects.toBeInstanceOf(
			CurriculumLessonNotFoundException,
		);
	});
});

describe('GetCourseLessonArticlesUseCase: колонка «Статьи» силлабуса', () => {
	it('у урока 3 коды Гл-01 и Зд-01, черновик для студента без ссылки', async () => {
		const index = await new GetCourseLessonArticlesUseCase(onlyGl01Published()).execute(
			COURSE.id,
			false,
		);
		const refs = index[lessonId(3)] ?? [];
		expect(refs.map((ref) => [ref.code, ref.published, ref.slug !== null])).toEqual([
			['Гл-01', true, true],
			['Зд-01', false, false],
		]);
	});

	it('каждый урок из силлабуса со статьями есть в индексе', async () => {
		const index = await new GetCourseLessonArticlesUseCase(
			InMemoryCurriculumRepository.syllabus(),
		).execute(COURSE.id, true);
		for (const [lesson, codes] of Object.entries(SYLLABUS_LESSON_ARTICLE_CODES)) {
			const refs = index[lessonId(Number(lesson))] ?? [];
			expect(refs.map((ref) => ref.code).sort()).toEqual([...codes].sort());
		}
	});
});

describe('GetCourseArticleCoverageUseCase: обзорная таблица', () => {
	it('все 6 статей учтены, итоги по модулям сходятся', async () => {
		const coverage = await new GetCourseArticleCoverageUseCase(
			InMemoryCurriculumRepository.syllabus(),
		).execute(COURSE.slug, false);

		expect(coverage.totals.articles).toBe(SYLLABUS_TOTAL_ARTICLES);
		expect(coverage.totals.lessons).toBe(SYLLABUS_TOTAL_LESSONS);
		expect(coverage.articlesWithoutLessons).toEqual([]);
		expect(coverage.lessonsOutsideModules).toEqual([]);
		expect(coverage.modules.reduce((sum, m) => sum + m.articlesCount, 0)).toBe(
			coverage.totals.articlesAcrossModules,
		);
	});

	it('статья без уроков попадает в отдельный список', async () => {
		const repo = InMemoryCurriculumRepository.syllabus();
		repo.links.set(GL_01, new Set());
		const coverage = await new GetCourseArticleCoverageUseCase(repo).execute(
			COURSE.slug,
			true,
		);
		expect(coverage.articlesWithoutLessons.map((ref) => ref.code)).toEqual(['Гл-01']);
	});
});

describe('GetCourseArticleCatalogUseCase', () => {
	it('студент видит только опубликованные статьи', async () => {
		const catalog = await new GetCourseArticleCatalogUseCase(onlyGl01Published()).execute(
			COURSE.slug,
			false,
		);
		expect(catalog.items.map((item) => item.code)).toEqual(['Гл-01']);
		expect(catalog.items[0]?.moduleIds).toHaveLength(1);
	});

	it('админ видит все статьи', async () => {
		const catalog = await new GetCourseArticleCatalogUseCase(onlyGl01Published()).execute(
			COURSE.slug,
			true,
		);
		expect(catalog.items).toHaveLength(SYLLABUS_TOTAL_ARTICLES);
	});
});

describe('GetArticleCurriculumUseCase', () => {
	it('Гл-01 → урок 3 и его модуль', async () => {
		const result = await new GetArticleCurriculumUseCase(
			InMemoryCurriculumRepository.syllabus(),
		).execute(GL_01, false);
		expect(result.lessons.map((lesson) => lesson.number)).toEqual([3]);
		expect(result.modules).toHaveLength(1);
	});

	it('статья без уроков → пусто', async () => {
		const repo = InMemoryCurriculumRepository.syllabus();
		repo.links.set(GL_01, new Set());
		await expect(
			new GetArticleCurriculumUseCase(repo).execute(GL_01, false),
		).resolves.toEqual({ lessons: [], modules: [] });
	});

	it('уроки неопубликованного курса видит только админ', async () => {
		const repo = InMemoryCurriculumRepository.syllabus({ course: { isPublished: false } });
		const useCase = new GetArticleCurriculumUseCase(repo);
		expect((await useCase.execute(GL_01, false)).lessons).toEqual([]);
		expect((await useCase.execute(GL_01, true)).lessons).toHaveLength(1);
	});
});

describe('SetArticleLessonsUseCase: единственная точка записи «статья → урок»', () => {
	it('перепривязка меняет колонку «Статьи» и модуль статьи', async () => {
		const repo = InMemoryCurriculumRepository.syllabus();
		const result = await new SetArticleLessonsUseCase(repo).execute(GL_01, [
			lessonId(1),
			lessonId(1),
		]);

		expect(result.lessons.map((lesson) => lesson.number)).toEqual([1]);
		const index = await new GetCourseLessonArticlesUseCase(repo).execute(COURSE.id, true);
		expect((index[lessonId(3)] ?? []).map((ref) => ref.code)).toEqual(['Зд-01']);
		expect((index[lessonId(1)] ?? []).map((ref) => ref.code)).toContain('Гл-01');
	});

	it('статья с кодом не может остаться без уроков', async () => {
		const repo = InMemoryCurriculumRepository.syllabus();
		await expect(
			new SetArticleLessonsUseCase(repo).execute(ZD_01, []),
		).rejects.toBeInstanceOf(CodedArticleRequiresLessonException);
	});

	it('статья без кода может остаться без уроков', async () => {
		const repo = InMemoryCurriculumRepository.syllabus();
		repo.articles.set('free', {
			id: 'free',
			slug: 'free',
			title: 'Без кода',
			status: 'PUBLISHED',
			kind: null,
			kindNumber: null,
			priority: null,
		});
		await expect(new SetArticleLessonsUseCase(repo).execute('free', [])).resolves.toEqual({
			lessons: [],
			modules: [],
		});
	});

	it('нет статьи, нет урока, уроки разных курсов → ошибки', async () => {
		const repo = InMemoryCurriculumRepository.syllabus();
		repo.lessons.set('foreign', {
			id: 'foreign',
			courseId: 'other',
			number: 1,
			title: 'x',
		});
		const useCase = new SetArticleLessonsUseCase(repo);

		await expect(useCase.execute('nope', [lessonId(1)])).rejects.toBeInstanceOf(
			CurriculumArticleNotFoundException,
		);
		await expect(useCase.execute(GL_01, ['nope'])).rejects.toBeInstanceOf(
			LessonsNotFoundException,
		);
		await expect(useCase.execute(GL_01, [lessonId(1), 'foreign'])).rejects.toBeInstanceOf(
			LessonsFromDifferentCoursesException,
		);
	});
});
