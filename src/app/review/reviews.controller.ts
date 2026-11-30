import {
	Body,
	Controller,
	Delete,
	Get,
	HttpCode,
	HttpStatus,
	Param,
	ParseUUIDPipe,
	Post,
	Put,
	Query,
	UseGuards,
} from '@nestjs/common';
import {
	ApiBadRequestResponse,
	ApiBearerAuth,
	ApiForbiddenResponse,
	ApiNotFoundResponse,
	ApiOkResponse,
	ApiOperation,
	ApiTags,
	ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { CurrentUser } from '@app/auth/decorators/current-user.decorator';
import { Public } from '@app/auth/decorators/public.decorator';
import { OptionalJwtAuthGuard } from '@app/auth/guards/optional-jwt-auth.guard';
import type { JwtPayload } from '@app/auth/strategies/jwt.strategy';

import type {
	CourseReviewSummary,
	MyReviewState,
	ReviewActor,
	ReviewRating,
	ReviewView,
} from '@domain/review/entities/review.entity';
import {
	DeleteMyReviewUseCase,
	GetCourseReviewSummaryUseCase,
	ListCourseReviewsUseCase,
	ModerateReviewUseCase,
	type ReviewPage,
	SaveMyReviewUseCase,
} from '@domain/review/use-cases/reviews.use-cases';

import { ReviewPageQueryDto } from './dto/review-page-query.dto';
import { SaveReviewDto } from './dto/save-review.dto';

const toActor = (user: JwtPayload): ReviewActor => ({ id: user.sub, role: user.role });

/** Отзыв меняют редко: 10 сохранений в минуту с IP хватает с запасом */
const WRITE_THROTTLE = { default: { limit: 10, ttl: 60_000 } };

/**
 * Отзывы о курсе (оценка 1–5 + текст) с премодерацией. Читать опубликованные — всем;
 * писать — вошедшим, которые отметили просмотренными 10 уроков: новый или изменённый
 * отзыв ждёт проверки. Админ отзывов не пишет, но одобряет (restore) и отклоняет (hide).
 * Свой отзыв — ресурс /reviews/me: PUT создаёт или правит, DELETE удаляет.
 */
@ApiTags('Reviews')
@Controller()
export class ReviewsController {
	public constructor(
		private readonly getSummary: GetCourseReviewSummaryUseCase,
		private readonly listReviews: ListCourseReviewsUseCase,
		private readonly saveMyReview: SaveMyReviewUseCase,
		private readonly deleteMyReview: DeleteMyReviewUseCase,
		private readonly moderateReview: ModerateReviewUseCase,
	) {}

	@Get('courses/:slug/reviews/summary')
	@Public()
	@UseGuards(OptionalJwtAuthGuard)
	@ApiOperation({
		summary: 'Сводка отзывов курса',
		description:
			'Средняя, число и распределение по звёздам (только опубликованные). ' +
			'Вошедшему — me: может ли он оставить отзыв и его отзыв',
	})
	@ApiOkResponse({ description: 'Сводка', type: Object })
	@ApiNotFoundResponse({ description: 'Курс не найден или не опубликован' })
	public async summary(
		@Param('slug') slug: string,
		@CurrentUser() user?: JwtPayload,
	): Promise<CourseReviewSummary> {
		return this.getSummary.execute(slug, user ? toActor(user) : null);
	}

	@Get('courses/:slug/reviews')
	@Public()
	@UseGuards(OptionalJwtAuthGuard)
	@ApiOperation({
		summary: 'Отзывы курса',
		description:
			'Новые сверху; ?rating=5 — фильтр. Публично — только опубликованные; ' +
			'админ видит все, ?status=PENDING — очередь модерации',
	})
	@ApiOkResponse({ description: '{ items, nextCursor }', type: Object })
	@ApiBadRequestResponse({ description: 'Повреждённый cursor' })
	public async list(
		@Param('slug') slug: string,
		@Query() query: ReviewPageQueryDto,
		@CurrentUser() user?: JwtPayload,
	): Promise<ReviewPage> {
		return this.listReviews.execute(slug, user ? toActor(user) : null, {
			cursor: query.cursor,
			limit: query.limit,
			rating: query.rating as ReviewRating | undefined,
			status: query.status,
		});
	}

	@Put('courses/:slug/reviews/me')
	@HttpCode(HttpStatus.OK)
	@Throttle(WRITE_THROTTLE)
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'Оставить или изменить свой отзыв' })
	@ApiOkResponse({ description: 'me после сохранения', type: Object })
	@ApiBadRequestResponse({ description: 'Оценка вне 1–5 или текст длиннее 2000' })
	@ApiForbiddenResponse({ description: 'Пройдено меньше 10 уроков или пишет админ' })
	@ApiUnauthorizedResponse({ description: 'Только для вошедших' })
	public async save(
		@Param('slug') slug: string,
		@Body() dto: SaveReviewDto,
		@CurrentUser() user: JwtPayload,
	): Promise<MyReviewState> {
		return this.saveMyReview.execute(slug, toActor(user), {
			rating: dto.rating,
			body: dto.body ?? '',
		});
	}

	@Delete('courses/:slug/reviews/me')
	@HttpCode(HttpStatus.OK)
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'Удалить свой отзыв', description: 'Идемпотентно' })
	@ApiOkResponse({ description: 'me после удаления', type: Object })
	public async remove(
		@Param('slug') slug: string,
		@CurrentUser() user: JwtPayload,
	): Promise<MyReviewState> {
		return this.deleteMyReview.execute(slug, toActor(user));
	}

	@Post('reviews/:id/hide')
	@HttpCode(HttpStatus.OK)
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'Отклонить или снять с публикации отзыв (админ)' })
	@ApiOkResponse({ description: 'Отзыв со статусом HIDDEN', type: Object })
	@ApiForbiddenResponse({ description: 'Только админ; отзыв ещё не отклонён' })
	public async hide(
		@Param('id', ParseUUIDPipe) id: string,
		@CurrentUser() user: JwtPayload,
	): Promise<ReviewView> {
		return this.moderateReview.execute(id, toActor(user), true);
	}

	@Post('reviews/:id/restore')
	@HttpCode(HttpStatus.OK)
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'Одобрить (опубликовать) отзыв (админ)' })
	@ApiOkResponse({ description: 'Отзыв со статусом PUBLISHED', type: Object })
	@ApiForbiddenResponse({ description: 'Только админ; отзыв ещё не опубликован' })
	public async restore(
		@Param('id', ParseUUIDPipe) id: string,
		@CurrentUser() user: JwtPayload,
	): Promise<ReviewView> {
		return this.moderateReview.execute(id, toActor(user), false);
	}
}
