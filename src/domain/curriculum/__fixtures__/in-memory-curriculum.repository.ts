import {
	SYLLABUS_ARTICLES,
	SYLLABUS_MODULES,
	SYLLABUS_TOTAL_LESSONS,
	type SyllabusArticle,
} from '@domain/shared/curriculum/syllabus';

import type {
	CourseCurriculumSnapshot,
	CurriculumArticle,
	CurriculumArticleStatus,
	CurriculumCourse,
	CurriculumLesson,
	CurriculumLessonWithCourse,
	CurriculumLink,
	CurriculumModule,
} from '../entities/curriculum.entity';
import type { ICurriculumRepository } from '../repositories/curriculum.repository.interface';

export const COURSE: CurriculumCourse = {
	id: 'course-regression',
	slug: 'regression-course',
	title: 'Регрессионный курс',
	isPublished: true,
};

export const lessonId = (number: number): string => `lesson-${number}`;
export const articleId = (code: string): string => `article-${code}`;

export interface SyllabusCurriculumOptions {
	/** Статус статьи по коду (по умолчанию все опубликованы) */
	statusOf?: (article: SyllabusArticle) => CurriculumArticleStatus;
	course?: Partial<CurriculumCourse>;
}

/** Хранилище «Статья → Урок → Модуль» в памяти, наполненное синтетическим планом курса */
export class InMemoryCurriculumRepository implements ICurriculumRepository {
	public readonly courses = new Map<string, CurriculumCourse>();
	public readonly modules = new Map<string, CurriculumModule[]>();
	public readonly lessons = new Map<string, CurriculumLesson>();
	public readonly articles = new Map<string, CurriculumArticle>();
	/** articleId → lessonIds */
	public readonly links = new Map<string, Set<string>>();

	public static syllabus(
		options: SyllabusCurriculumOptions = {},
	): InMemoryCurriculumRepository {
		const repo = new InMemoryCurriculumRepository();
		const course = { ...COURSE, ...options.course };
		repo.courses.set(course.id, course);
		repo.modules.set(
			course.id,
			SYLLABUS_MODULES.map((m) => ({
				id: `module-${String(m.orderIndex).padStart(2, '0')}`,
				title: m.title,
				orderIndex: m.orderIndex,
				lessonFrom: m.lessonFrom,
				lessonTo: m.lessonTo,
			})),
		);
		for (let n = 1; n <= SYLLABUS_TOTAL_LESSONS; n++) {
			repo.lessons.set(lessonId(n), {
				id: lessonId(n),
				courseId: course.id,
				number: n,
				title: `Урок ${n}`,
			});
		}
		for (const fixture of SYLLABUS_ARTICLES) {
			const id = articleId(fixture.code);
			repo.articles.set(id, {
				id,
				slug: id,
				title: fixture.title,
				status: options.statusOf?.(fixture) ?? 'PUBLISHED',
				kind: fixture.kind,
				kindNumber: fixture.kindNumber,
				priority: fixture.priority,
			});
			repo.links.set(id, new Set(fixture.lessons.map(lessonId)));
		}
		return repo;
	}

	public snapshot(courseId = COURSE.id): CourseCurriculumSnapshot {
		return {
			modules: this.modules.get(courseId) ?? [],
			lessons: [...this.lessons.values()].filter((l) => l.courseId === courseId),
			links: this.linksOf(courseId),
		};
	}

	private linksOf(courseId: string): CurriculumLink[] {
		const result: CurriculumLink[] = [];
		for (const [articleKey, lessonIds] of this.links) {
			const article = this.articles.get(articleKey);
			if (!article) continue;
			for (const id of lessonIds) {
				if (this.lessons.get(id)?.courseId === courseId)
					result.push({ lessonId: id, article });
			}
		}
		return result;
	}

	public async findCourseBySlug(slug: string): Promise<CurriculumCourse | null> {
		return [...this.courses.values()].find((c) => c.slug === slug) ?? null;
	}

	public async findModules(courseId: string): Promise<CurriculumModule[]> {
		return [...(this.modules.get(courseId) ?? [])];
	}

	public async findLessonsByCourse(courseId: string): Promise<CurriculumLesson[]> {
		return [...this.lessons.values()].filter((l) => l.courseId === courseId);
	}

	public async findLessonsByIds(ids: readonly string[]): Promise<CurriculumLesson[]> {
		return ids.flatMap((id) => {
			const lesson = this.lessons.get(id);
			return lesson ? [lesson] : [];
		});
	}

	public async findLinksByCourse(courseId: string): Promise<CurriculumLink[]> {
		return this.linksOf(courseId);
	}

	public async findArticleById(id: string): Promise<CurriculumArticle | null> {
		return this.articles.get(id) ?? null;
	}

	public async findLessonsOfArticle(id: string): Promise<CurriculumLessonWithCourse[]> {
		return [...(this.links.get(id) ?? [])].flatMap((lid) => {
			const lesson = this.lessons.get(lid);
			const course = lesson && this.courses.get(lesson.courseId);
			return lesson && course
				? [
						{
							...lesson,
							courseSlug: course.slug,
							isCoursePublished: course.isPublished,
						},
					]
				: [];
		});
	}

	public async findCodedArticles(): Promise<CurriculumArticle[]> {
		return [...this.articles.values()].filter((a) => a.kind !== null);
	}

	public async replaceArticleLessons(
		id: string,
		lessonIds: readonly string[],
	): Promise<void> {
		this.links.set(id, new Set(lessonIds));
	}
}
