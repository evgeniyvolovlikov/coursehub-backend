import type { ArticleCurriculum, CurriculumModule } from '../entities/curriculum.entity';
import type { ICurriculumRepository } from '../repositories/curriculum.repository.interface';
import { buildArticleCurriculum } from '../utils/curriculum-views';

/**
 * Уроки и модули статьи. Видимость самой статьи проверяет вызывающий
 * (GetArticleByIdUseCase): здесь — только уроки неопубликованных курсов.
 */
export class GetArticleCurriculumUseCase {
	public constructor(private readonly repository: ICurriculumRepository) {}

	public async execute(articleId: string, isAdmin: boolean): Promise<ArticleCurriculum> {
		const lessons = await this.repository.findLessonsOfArticle(articleId);
		if (lessons.length === 0) return { lessons: [], modules: [] };

		const courseIds = [...new Set(lessons.map((lesson) => lesson.courseId))];
		const modules = await Promise.all(
			courseIds.map((courseId) => this.repository.findModules(courseId)),
		);
		const modulesByCourse = new Map<string, readonly CurriculumModule[]>(
			courseIds.map((courseId, i) => [courseId, modules[i] ?? []]),
		);

		return buildArticleCurriculum(lessons, modulesByCourse, isAdmin);
	}
}
