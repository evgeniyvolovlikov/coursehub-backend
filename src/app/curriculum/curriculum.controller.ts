import { Body, Controller, Get, Param, ParseUUIDPipe, Put, UseGuards } from '@nestjs/common';
import {
	ApiBadRequestResponse,
	ApiBearerAuth,
	ApiForbiddenResponse,
	ApiNotFoundResponse,
	ApiOkResponse,
	ApiOperation,
	ApiTags,
} from '@nestjs/swagger';

import { CurrentUser } from '@app/auth/decorators/current-user.decorator';
import { Public } from '@app/auth/decorators/public.decorator';
import { Roles } from '@app/auth/decorators/roles.decorator';
import { OptionalJwtAuthGuard } from '@app/auth/guards/optional-jwt-auth.guard';
import { RolesGuard } from '@app/auth/guards/roles.guard';
import type { JwtPayload } from '@app/auth/strategies/jwt.strategy';

import type {
	ArticleCurriculum,
	CourseArticleCatalog,
	CourseArticleCoverage,
	LessonPanelArticles,
} from '@domain/curriculum/entities/curriculum.entity';
import { GetCourseArticleCatalogUseCase } from '@domain/curriculum/use-cases/get-course-article-catalog.use-case';
import { GetCourseArticleCoverageUseCase } from '@domain/curriculum/use-cases/get-course-article-coverage.use-case';
import { GetLessonPanelArticlesUseCase } from '@domain/curriculum/use-cases/get-lesson-panel-articles.use-case';
import { SetArticleLessonsUseCase } from '@domain/curriculum/use-cases/set-article-lessons.use-case';

import { SetArticleLessonsDto } from './dto/set-article-lessons.dto';

/**
 * Связь «Статья → Урок → Модуль». Пути принадлежат ресурсам articles и courses, поэтому
 * контроллер без префикса. JwtAuthGuard глобальный (APP_GUARD): на методах — только
 * RolesGuard или @Public + OptionalJwtAuthGuard (админ видит черновики).
 */
@ApiTags('Curriculum')
@Controller()
export class CurriculumController {
	public constructor(
		private readonly setArticleLessonsUseCase: SetArticleLessonsUseCase,
		private readonly getLessonPanelArticlesUseCase: GetLessonPanelArticlesUseCase,
		private readonly getCourseArticleCoverageUseCase: GetCourseArticleCoverageUseCase,
		private readonly getCourseArticleCatalogUseCase: GetCourseArticleCatalogUseCase,
	) {}

	@Put('articles/:id/lessons')
	@UseGuards(RolesGuard)
	@Roles('ADMIN')
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Привязать статью к урокам',
		description:
			'Полная замена уроков статьи. Модули статьи, колонка «Статьи» силлабуса и ' +
			'агрегаты по модулям вычисляются из этой связи. ADMIN only',
	})
	@ApiOkResponse({ description: 'Уроки и вычисленные модули статьи', type: Object })
	@ApiBadRequestResponse({
		description: 'Уроки из разных курсов или пустой список у статьи с кодом',
	})
	@ApiNotFoundResponse({ description: 'Статья или часть уроков не найдены' })
	@ApiForbiddenResponse({ description: 'ADMIN role required' })
	public async setArticleLessons(
		@Param('id', ParseUUIDPipe) id: string,
		@Body() dto: SetArticleLessonsDto,
	): Promise<ArticleCurriculum> {
		return this.setArticleLessonsUseCase.execute(id, dto.lessonIds);
	}

	@Get('courses/:slug/lessons/:lessonId/articles')
	@Public()
	@UseGuards(OptionalJwtAuthGuard)
	@ApiOperation({
		summary: 'Статьи боковой панели урока',
		description:
			'scope=lesson — статьи урока; scope=module — у урока статей нет, показаны статьи ' +
			'его модуля. Не-админ видит только опубликованные статьи',
	})
	@ApiOkResponse({ description: 'Статьи панели', type: Object })
	@ApiNotFoundResponse({ description: 'Курс или урок не найден' })
	public async getLessonPanelArticles(
		@Param('slug') slug: string,
		@Param('lessonId', ParseUUIDPipe) lessonId: string,
		@CurrentUser() user?: JwtPayload,
	): Promise<LessonPanelArticles> {
		return this.getLessonPanelArticlesUseCase.execute(
			slug,
			lessonId,
			user?.role === 'ADMIN',
		);
	}

	@Get('courses/:slug/article-coverage')
	@Public()
	@UseGuards(OptionalJwtAuthGuard)
	@ApiOperation({
		summary: 'Обзорная таблица: статьи по модулям',
		description:
			'Считаются все запланированные статьи с кодом, включая черновики; у черновиков ' +
			'для не-админа скрыты id, slug и title. totals.articles — уникальные статьи курса',
	})
	@ApiOkResponse({ description: 'Покрытие курса статьями', type: Object })
	@ApiNotFoundResponse({ description: 'Курс не найден' })
	public async getCourseArticleCoverage(
		@Param('slug') slug: string,
		@CurrentUser() user?: JwtPayload,
	): Promise<CourseArticleCoverage> {
		return this.getCourseArticleCoverageUseCase.execute(slug, user?.role === 'ADMIN');
	}

	@Get('courses/:slug/articles')
	@Public()
	@UseGuards(OptionalJwtAuthGuard)
	@ApiOperation({
		summary: 'Каталог статей курса для фильтра справочника',
		description:
			'Все статьи с кодом, привязанные к урокам курса: уроки, вычисленные модули и порядок ' +
			'«Плана статей». Не-админ видит только опубликованные статьи',
	})
	@ApiOkResponse({ description: 'Модули курса и статьи', type: Object })
	@ApiNotFoundResponse({ description: 'Курс не найден' })
	public async getCourseArticleCatalog(
		@Param('slug') slug: string,
		@CurrentUser() user?: JwtPayload,
	): Promise<CourseArticleCatalog> {
		return this.getCourseArticleCatalogUseCase.execute(slug, user?.role === 'ADMIN');
	}
}
