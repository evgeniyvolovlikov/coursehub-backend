import { Module } from '@nestjs/common';

import { GetArticleCurriculumUseCase } from '@domain/curriculum/use-cases/get-article-curriculum.use-case';
import { GetCourseArticleCatalogUseCase } from '@domain/curriculum/use-cases/get-course-article-catalog.use-case';
import { GetCourseArticleCoverageUseCase } from '@domain/curriculum/use-cases/get-course-article-coverage.use-case';
import { GetCourseLessonArticlesUseCase } from '@domain/curriculum/use-cases/get-course-lesson-articles.use-case';
import { GetLessonPanelArticlesUseCase } from '@domain/curriculum/use-cases/get-lesson-panel-articles.use-case';
import { SetArticleLessonsUseCase } from '@domain/curriculum/use-cases/set-article-lessons.use-case';
import { CURRICULUM_REPOSITORY_TOKEN } from '@domain/shared/repository-tokens';

import { PrismaCurriculumRepository } from '@infrastructure/curriculum/repositories/prisma-curriculum.repository';

import { provideUseCase } from '../app.providers';
import { CurriculumController } from './curriculum.controller';

/**
 * Срез «Статья → Урок → Модуль». Экспортирует use-case'ы, которыми ArticleModule и
 * CourseModule дополняют свои ответы (уроки статьи, колонка «Статьи» в скелете курса):
 * композиция на уровне app, домены статей и курсов друг о друге не знают.
 */
@Module({
	controllers: [CurriculumController],
	providers: [
		{ provide: CURRICULUM_REPOSITORY_TOKEN, useClass: PrismaCurriculumRepository },
		provideUseCase(SetArticleLessonsUseCase, CURRICULUM_REPOSITORY_TOKEN),
		provideUseCase(GetArticleCurriculumUseCase, CURRICULUM_REPOSITORY_TOKEN),
		provideUseCase(GetLessonPanelArticlesUseCase, CURRICULUM_REPOSITORY_TOKEN),
		provideUseCase(GetCourseArticleCoverageUseCase, CURRICULUM_REPOSITORY_TOKEN),
		provideUseCase(GetCourseArticleCatalogUseCase, CURRICULUM_REPOSITORY_TOKEN),
		provideUseCase(GetCourseLessonArticlesUseCase, CURRICULUM_REPOSITORY_TOKEN),
	],
	exports: [GetArticleCurriculumUseCase, GetCourseLessonArticlesUseCase],
})
export class CurriculumModule {}
