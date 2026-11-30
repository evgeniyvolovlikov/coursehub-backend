import { formatArticleCode } from '@domain/shared/curriculum';

import type { ArticleCurriculum } from '../entities/curriculum.entity';
import {
	CodedArticleRequiresLessonException,
	CurriculumArticleNotFoundException,
	LessonsFromDifferentCoursesException,
	LessonsNotFoundException,
} from '../exceptions/curriculum.exceptions';
import type { ICurriculumRepository } from '../repositories/curriculum.repository.interface';
import { isCodedArticle } from '../utils/curriculum-views';
import { GetArticleCurriculumUseCase } from './get-article-curriculum.use-case';

/**
 * Полная замена уроков статьи (PUT). Это единственная точка записи связи
 * «статья → урок»: колонка «Статьи» силлабуса и агрегаты по модулям меняются вместе с ней.
 * Модуль статьи не передаётся — он вычисляется из номеров уроков.
 */
export class SetArticleLessonsUseCase {
	private readonly getArticleCurriculum: GetArticleCurriculumUseCase;

	public constructor(private readonly repository: ICurriculumRepository) {
		this.getArticleCurriculum = new GetArticleCurriculumUseCase(repository);
	}

	public async execute(
		articleId: string,
		lessonIds: readonly string[],
	): Promise<ArticleCurriculum> {
		const article = await this.repository.findArticleById(articleId);
		if (!article) {
			throw new CurriculumArticleNotFoundException(articleId);
		}

		const uniqueIds = [...new Set(lessonIds)];

		if (uniqueIds.length === 0 && isCodedArticle(article)) {
			throw new CodedArticleRequiresLessonException(formatArticleCode(article));
		}

		if (uniqueIds.length > 0) {
			const lessons = await this.repository.findLessonsByIds(uniqueIds);
			const found = new Set(lessons.map((lesson) => lesson.id));
			const missing = uniqueIds.filter((id) => !found.has(id));
			if (missing.length > 0) {
				throw new LessonsNotFoundException(missing);
			}
			if (new Set(lessons.map((lesson) => lesson.courseId)).size > 1) {
				throw new LessonsFromDifferentCoursesException();
			}
		}

		await this.repository.replaceArticleLessons(articleId, uniqueIds);
		// Ответ — для админки, поэтому без фильтра по публикации курса
		return this.getArticleCurriculum.execute(articleId, true);
	}
}
