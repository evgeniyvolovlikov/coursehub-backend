import { InMemoryArticleRepository } from '@domain/article/__fixtures__/in-memory-article.repository';
import { InMemoryCourseRepository } from '@domain/course/__fixtures__/in-memory-course.repository';
import type {
	CurriculumArticle,
	CurriculumCourse,
	CurriculumLesson,
	CurriculumLessonWithCourse,
	CurriculumLink,
	CurriculumModule,
} from '@domain/curriculum/entities/curriculum.entity';
import type { ICurriculumRepository } from '@domain/curriculum/repositories/curriculum.repository.interface';
import type { UserEntity } from '@domain/user/entities/user.entity';
import type { CreateUserData } from '@domain/user/repositories/user.repository.interface';

import type { SeedRepositories, SeedUserRepository } from '../syllabus-seeder';

const AT = new Date('2026-10-19T00:00:00.000Z');

class InMemorySeedUserRepository implements SeedUserRepository {
	public readonly users = new Map<string, UserEntity>();
	private seq = 0;

	public async findFirstAdmin(): Promise<UserEntity | null> {
		return [...this.users.values()].find((u) => u.role === 'ADMIN') ?? null;
	}

	public async create(data: CreateUserData): Promise<UserEntity> {
		const user: UserEntity = {
			id: `user-${++this.seq}`,
			role: data.role ?? 'USER',
			createdAt: AT,
			updatedAt: AT,
		};
		this.users.set(user.id, user);
		return user;
	}
}

/**
 * Срез curriculum поверх репозиториев курса и статей: одна «база» на три репозитория,
 * как в PostgreSQL. Связи хранятся здесь (таблица article_lessons).
 */
class InMemoryLinkedCurriculumRepository implements ICurriculumRepository {
	/** articleId → lessonIds */
	public readonly links = new Map<string, Set<string>>();

	public constructor(
		private readonly courses: InMemoryCourseRepository,
		private readonly articles: InMemoryArticleRepository,
	) {}

	private toLesson(id: string): CurriculumLesson | null {
		const lesson = this.courses.lessons.get(id);
		return lesson
			? {
					id: lesson.id,
					courseId: lesson.courseId,
					number: lesson.sequenceOrder,
					title: lesson.title,
				}
			: null;
	}

	private toArticle(id: string): CurriculumArticle | null {
		const article = this.articles.articles.get(id);
		return article
			? {
					id: article.id,
					slug: article.slug,
					title: article.title,
					status: article.status,
					kind: article.kind,
					kindNumber: article.kindNumber,
					priority: article.priority,
				}
			: null;
	}

	public async findCourseBySlug(slug: string): Promise<CurriculumCourse | null> {
		const course = await this.courses.findCourseBySlug(slug);
		return course
			? {
					id: course.id,
					slug: course.slug,
					title: course.title,
					isPublished: course.isPublished,
				}
			: null;
	}

	public async findModules(courseId: string): Promise<CurriculumModule[]> {
		return (await this.courses.findModuleRanges(courseId)).map((m) => ({
			id: m.sectionId,
			title: m.title,
			orderIndex: m.orderIndex,
			lessonFrom: m.lessonFrom,
			lessonTo: m.lessonTo,
		}));
	}

	public async findLessonsByCourse(courseId: string): Promise<CurriculumLesson[]> {
		return [...this.courses.lessons.values()]
			.filter((l) => l.courseId === courseId)
			.flatMap((l) => this.toLesson(l.id) ?? []);
	}

	public async findLessonsByIds(ids: readonly string[]): Promise<CurriculumLesson[]> {
		return ids.flatMap((id) => this.toLesson(id) ?? []);
	}

	public async findLinksByCourse(courseId: string): Promise<CurriculumLink[]> {
		const result: CurriculumLink[] = [];
		for (const [articleId, lessonIds] of this.links) {
			const article = this.toArticle(articleId);
			if (!article) continue;
			for (const lessonId of lessonIds) {
				if (this.courses.lessons.get(lessonId)?.courseId === courseId) {
					result.push({ lessonId, article });
				}
			}
		}
		return result;
	}

	public async findArticleById(id: string): Promise<CurriculumArticle | null> {
		return this.toArticle(id);
	}

	public async findLessonsOfArticle(
		articleId: string,
	): Promise<CurriculumLessonWithCourse[]> {
		return [...(this.links.get(articleId) ?? [])].flatMap((id) => {
			const lesson = this.toLesson(id);
			const course = lesson && this.courses.courses.get(lesson.courseId);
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
		return [...this.articles.articles.values()]
			.filter((a) => a.kind !== null)
			.flatMap((a) => this.toArticle(a.id) ?? []);
	}

	public async replaceArticleLessons(
		articleId: string,
		lessonIds: readonly string[],
	): Promise<void> {
		this.links.set(articleId, new Set(lessonIds));
	}
}

/** Пустая «база» для seed: курсы, статьи, связи и пользователи в памяти */
export class InMemorySeedWorld {
	public readonly courses = new InMemoryCourseRepository();
	public readonly articles = new InMemoryArticleRepository();
	public readonly curriculum = new InMemoryLinkedCurriculumRepository(
		this.courses,
		this.articles,
	);
	public readonly users = new InMemorySeedUserRepository();

	public get repositories(): SeedRepositories {
		return {
			courses: this.courses,
			articles: this.articles,
			curriculum: this.curriculum,
			users: this.users,
		};
	}
}
