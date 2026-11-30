import type {
	CurriculumArticle,
	CurriculumCourse,
	CurriculumLesson,
	CurriculumLessonWithCourse,
	CurriculumLink,
	CurriculumModule,
} from '../entities/curriculum.entity';

// Токен — в @domain/shared/repository-tokens
export interface ICurriculumRepository {
	findCourseBySlug(slug: string): Promise<CurriculumCourse | null>;
	/** Только секции с диапазоном уроков, по возрастанию lessonFrom */
	findModules(courseId: string): Promise<CurriculumModule[]>;
	findLessonsByCourse(courseId: string): Promise<CurriculumLesson[]>;
	findLessonsByIds(ids: readonly string[]): Promise<CurriculumLesson[]>;
	/** Все связи статья ↔ урок по урокам курса, вместе с данными статей */
	findLinksByCourse(courseId: string): Promise<CurriculumLink[]>;

	findArticleById(id: string): Promise<CurriculumArticle | null>;
	findLessonsOfArticle(articleId: string): Promise<CurriculumLessonWithCourse[]>;
	/** Все статьи с кодом (для поиска статей без уроков) */
	findCodedArticles(): Promise<CurriculumArticle[]>;

	/** Атомарная полная замена уроков статьи */
	replaceArticleLessons(articleId: string, lessonIds: readonly string[]): Promise<void>;
}
