import {
	Body,
	Controller,
	Delete,
	Get,
	HttpCode,
	HttpStatus,
	Param,
	ParseUUIDPipe,
	Put,
	UseGuards,
} from '@nestjs/common';
import {
	ApiBadRequestResponse,
	ApiBearerAuth,
	ApiNotFoundResponse,
	ApiOkResponse,
	ApiOperation,
	ApiTags,
	ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { CurrentUser } from '@app/auth/decorators/current-user.decorator';
import { Public } from '@app/auth/decorators/public.decorator';
import { OptionalJwtAuthGuard } from '@app/auth/guards/optional-jwt-auth.guard';
import type { JwtPayload } from '@app/auth/strategies/jwt.strategy';

import type {
	EngagementActor,
	EngagementSummary,
	MyLikesView,
} from '@domain/engagement/entities/engagement.entity';
import { GetEngagementSummaryUseCase } from '@domain/engagement/use-cases/get-engagement-summary.use-case';
import { ListMyLikesUseCase } from '@domain/engagement/use-cases/list-my-likes.use-case';
import { RecordArticleViewUseCase } from '@domain/engagement/use-cases/record-article-view.use-case';
import { RecordLessonViewUseCase } from '@domain/engagement/use-cases/record-lesson-view.use-case';
import { SetLikeUseCase } from '@domain/engagement/use-cases/set-like.use-case';

import { RecordLessonViewDto } from './dto/record-lesson-view.dto';

const toActor = (user: JwtPayload): EngagementActor => ({ id: user.sub, role: user.role });

/**
 * Просмотры, лайки и счётчики под видеоуроками и статьями. Пути принадлежат ресурсам lessons и
 * articles, поэтому контроллер без префикса. JwtAuthGuard глобальный: лайк — только
 * вошедшим (401 гостю), чтение счётчиков — публично.
 * PUT /…/like — поставить, DELETE /…/like — снять: оба идемпотентны.
 * PUT /…/view — засчитать просмотр: идемпотентно, админ в счётчик не попадает.
 * GET /likes/me — «Понравилось» в профиле: свои лайки уроков и статей.
 */
@ApiTags('Engagement')
@Controller()
export class EngagementController {
	public constructor(
		private readonly getEngagementSummaryUseCase: GetEngagementSummaryUseCase,
		private readonly setLikeUseCase: SetLikeUseCase,
		private readonly recordLessonViewUseCase: RecordLessonViewUseCase,
		private readonly recordArticleViewUseCase: RecordArticleViewUseCase,
		private readonly listMyLikesUseCase: ListMyLikesUseCase,
	) {}

	// --- Профиль ---

	@Get('likes/me')
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Понравилось: мои лайки',
		description:
			'Лайкнутые видеоуроки (опубликованных курсов) и опубликованные статьи, ' +
			'новые сверху, до 50 каждого типа; total — общее число',
	})
	@ApiOkResponse({
		description: '{ lessons: { items, total }, articles: { items, total } }',
		type: Object,
	})
	@ApiUnauthorizedResponse({ description: 'Только для вошедших' })
	public async myLikes(@CurrentUser() user: JwtPayload): Promise<MyLikesView> {
		return this.listMyLikesUseCase.execute(toActor(user));
	}

	// --- Видеоурок ---

	@Get('courses/lessons/:lessonId/engagement')
	@Public()
	@UseGuards(OptionalJwtAuthGuard)
	@ApiOperation({ summary: 'Просмотры, лайки и комментарии урока' })
	@ApiOkResponse({ description: 'Счётчики и состояние пользователя', type: Object })
	@ApiNotFoundResponse({ description: 'Урок не найден или курс не опубликован' })
	public async getLessonEngagement(
		@Param('lessonId', ParseUUIDPipe) lessonId: string,
		@CurrentUser() user?: JwtPayload,
	): Promise<EngagementSummary> {
		return this.getEngagementSummaryUseCase.execute(
			'LESSON',
			lessonId,
			user ? toActor(user) : null,
		);
	}

	@Put('courses/lessons/:lessonId/like')
	@HttpCode(HttpStatus.OK)
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'Лайкнуть урок' })
	@ApiOkResponse({ description: 'Счётчики после лайка', type: Object })
	@ApiUnauthorizedResponse({ description: 'Только для вошедших' })
	public async likeLesson(
		@Param('lessonId', ParseUUIDPipe) lessonId: string,
		@CurrentUser() user: JwtPayload,
	): Promise<EngagementSummary> {
		return this.setLikeUseCase.execute('LESSON', lessonId, toActor(user), true);
	}

	@Delete('courses/lessons/:lessonId/like')
	@HttpCode(HttpStatus.OK)
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'Снять лайк с урока' })
	@ApiOkResponse({ description: 'Счётчики после снятия лайка', type: Object })
	public async unlikeLesson(
		@Param('lessonId', ParseUUIDPipe) lessonId: string,
		@CurrentUser() user: JwtPayload,
	): Promise<EngagementSummary> {
		return this.setLikeUseCase.execute('LESSON', lessonId, toActor(user), false);
	}

	@Put('courses/lessons/:lessonId/view')
	@HttpCode(HttpStatus.OK)
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Засчитать просмотр урока',
		description:
			'Плеер шлёт после min(30 с, 25% длительности) реального воспроизведения. ' +
			'Один пользователь — один просмотр; просмотры админа не считаются (ответ 200 без записи)',
	})
	@ApiOkResponse({ description: 'Счётчики после просмотра', type: Object })
	@ApiBadRequestResponse({ description: 'Порог не набран или данные плеера некорректны' })
	@ApiUnauthorizedResponse({ description: 'Только для вошедших' })
	@ApiNotFoundResponse({ description: 'Урок не найден или курс не опубликован' })
	public async viewLesson(
		@Param('lessonId', ParseUUIDPipe) lessonId: string,
		@Body() dto: RecordLessonViewDto,
		@CurrentUser() user: JwtPayload,
	): Promise<EngagementSummary> {
		return this.recordLessonViewUseCase.execute(lessonId, toActor(user), {
			watchedSeconds: dto.watchedSeconds,
			durationSeconds: dto.durationSeconds ?? null,
		});
	}

	// --- Статья ---

	@Get('articles/:id/engagement')
	@Public()
	@UseGuards(OptionalJwtAuthGuard)
	@ApiOperation({ summary: 'Просмотры и лайки статьи' })
	@ApiOkResponse({ description: 'Счётчики и состояние пользователя', type: Object })
	@ApiNotFoundResponse({ description: 'Статья не найдена или не опубликована' })
	public async getArticleEngagement(
		@Param('id', ParseUUIDPipe) id: string,
		@CurrentUser() user?: JwtPayload,
	): Promise<EngagementSummary> {
		return this.getEngagementSummaryUseCase.execute(
			'ARTICLE',
			id,
			user ? toActor(user) : null,
		);
	}

	@Put('articles/:id/like')
	@HttpCode(HttpStatus.OK)
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'Лайкнуть статью' })
	@ApiOkResponse({ description: 'Счётчики после лайка', type: Object })
	@ApiUnauthorizedResponse({ description: 'Только для вошедших' })
	public async likeArticle(
		@Param('id', ParseUUIDPipe) id: string,
		@CurrentUser() user: JwtPayload,
	): Promise<EngagementSummary> {
		return this.setLikeUseCase.execute('ARTICLE', id, toActor(user), true);
	}

	@Delete('articles/:id/like')
	@HttpCode(HttpStatus.OK)
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'Снять лайк со статьи' })
	@ApiOkResponse({ description: 'Счётчики после снятия лайка', type: Object })
	public async unlikeArticle(
		@Param('id', ParseUUIDPipe) id: string,
		@CurrentUser() user: JwtPayload,
	): Promise<EngagementSummary> {
		return this.setLikeUseCase.execute('ARTICLE', id, toActor(user), false);
	}

	@Put('articles/:id/view')
	@HttpCode(HttpStatus.OK)
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Засчитать просмотр статьи',
		description:
			'Шлётся при открытии статьи. Один пользователь — один просмотр; ' +
			'просмотры админа не считаются (ответ 200 без записи)',
	})
	@ApiOkResponse({ description: 'Счётчики после просмотра', type: Object })
	@ApiUnauthorizedResponse({ description: 'Только для вошедших' })
	@ApiNotFoundResponse({ description: 'Статья не найдена или не опубликована' })
	public async viewArticle(
		@Param('id', ParseUUIDPipe) id: string,
		@CurrentUser() user: JwtPayload,
	): Promise<EngagementSummary> {
		return this.recordArticleViewUseCase.execute(id, toActor(user));
	}
}
