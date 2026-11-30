import {
	Body,
	Controller,
	Delete,
	Get,
	HttpCode,
	HttpStatus,
	Param,
	ParseUUIDPipe,
	Patch,
	Post,
	Put,
	Query,
	UseGuards,
} from '@nestjs/common';
import {
	ApiBadRequestResponse,
	ApiBearerAuth,
	ApiConflictResponse,
	ApiCreatedResponse,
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
	CommentLikeSummary,
	CommentPage,
	CommentThreadView,
	CommentView,
	EngagementActor,
} from '@domain/engagement/entities/engagement.entity';
import { CreateCommentUseCase } from '@domain/engagement/use-cases/create-comment.use-case';
import { EditCommentUseCase } from '@domain/engagement/use-cases/edit-comment.use-case';
import { GetCommentThreadUseCase } from '@domain/engagement/use-cases/get-comment-thread.use-case';
import { ListCommentRepliesUseCase } from '@domain/engagement/use-cases/list-comment-replies.use-case';
import { ListLessonCommentsUseCase } from '@domain/engagement/use-cases/list-lesson-comments.use-case';
import {
	type RemoveCommentResult,
	RemoveCommentUseCase,
} from '@domain/engagement/use-cases/remove-comment.use-case';
import { ReplyToCommentUseCase } from '@domain/engagement/use-cases/reply-to-comment.use-case';
import { RestoreCommentUseCase } from '@domain/engagement/use-cases/restore-comment.use-case';
import { SetCommentLikeUseCase } from '@domain/engagement/use-cases/set-comment-like.use-case';

import { CommentBodyDto } from './dto/comment-body.dto';
import { CommentPageQueryDto } from './dto/comment-page-query.dto';

const toActor = (user: JwtPayload): EngagementActor => ({ id: user.sub, role: user.role });

/**
 * Новые комментарии и ответы — не чаще 10 в минуту: защита от флуда. ThrottlerGuard
 * глобальный и стоит раньше JwtAuthGuard, поэтому лимит считается по IP, а не по аккаунту.
 */
const WRITE_THROTTLE = { default: { limit: 10, ttl: 60_000 } };

/**
 * Комментарии под видеоуроками. Читать — всем (гостю тоже), писать, лайкать, править —
 * только вошедшим (JwtAuthGuard глобальный). Права проверяет домен (comment-policy.ts):
 * автор правит и удаляет своё, админ скрывает и восстанавливает любое.
 * Один уровень ответов: ответ на ответ попадает в ветку корня.
 */
@ApiTags('Comments')
@Controller()
export class CommentsController {
	public constructor(
		private readonly listLessonComments: ListLessonCommentsUseCase,
		private readonly listCommentReplies: ListCommentRepliesUseCase,
		private readonly createComment: CreateCommentUseCase,
		private readonly replyToComment: ReplyToCommentUseCase,
		private readonly editComment: EditCommentUseCase,
		private readonly removeComment: RemoveCommentUseCase,
		private readonly restoreComment: RestoreCommentUseCase,
		private readonly setCommentLike: SetCommentLikeUseCase,
		private readonly getCommentThread: GetCommentThreadUseCase,
	) {}

	@Get('courses/lessons/:lessonId/comments')
	@Public()
	@UseGuards(OptionalJwtAuthGuard)
	@ApiOperation({
		summary: 'Лента комментариев урока',
		description:
			'Корни — новые сверху, к каждому до 3 первых ответов и repliesCursor для «Ещё ответы». ' +
			'Удалённый комментарий с ответами — заглушка (body: null)',
	})
	@ApiOkResponse({ description: 'Страница ленты', type: Object })
	@ApiBadRequestResponse({ description: 'Повреждённый cursor' })
	@ApiNotFoundResponse({ description: 'Урок не найден или курс не опубликован' })
	public async list(
		@Param('lessonId', ParseUUIDPipe) lessonId: string,
		@Query() query: CommentPageQueryDto,
		@CurrentUser() user?: JwtPayload,
	): Promise<CommentPage<CommentThreadView>> {
		return this.listLessonComments.execute(lessonId, user ? toActor(user) : null, query);
	}

	@Post('courses/lessons/:lessonId/comments')
	@Throttle(WRITE_THROTTLE)
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'Написать комментарий к уроку' })
	@ApiCreatedResponse({ description: 'Созданный комментарий', type: Object })
	@ApiBadRequestResponse({ description: 'Пустой текст или длиннее 2000 символов' })
	@ApiUnauthorizedResponse({ description: 'Только для вошедших' })
	public async create(
		@Param('lessonId', ParseUUIDPipe) lessonId: string,
		@Body() dto: CommentBodyDto,
		@CurrentUser() user: JwtPayload,
	): Promise<CommentView> {
		return this.createComment.execute(lessonId, toActor(user), dto.body);
	}

	@Get('comments/:id/replies')
	@Public()
	@UseGuards(OptionalJwtAuthGuard)
	@ApiOperation({
		summary: 'Ещё ответы ветки',
		description: 'Ответы по порядку после cursor',
	})
	@ApiOkResponse({ description: 'Страница ответов', type: Object })
	@ApiNotFoundResponse({ description: 'Комментарий не найден' })
	public async replies(
		@Param('id', ParseUUIDPipe) id: string,
		@Query() query: CommentPageQueryDto,
		@CurrentUser() user?: JwtPayload,
	): Promise<CommentPage<CommentView>> {
		return this.listCommentReplies.execute(id, user ? toActor(user) : null, query);
	}

	@Get('comments/:id/thread')
	@Public()
	@UseGuards(OptionalJwtAuthGuard)
	@ApiOperation({
		summary: 'Ветка комментария до него самого',
		description:
			'Переход из уведомления: корень и ответы до нужного включительно; ' +
			'repliesCursor — если в ветке есть ответы дальше',
	})
	@ApiOkResponse({ description: 'Ветка как в ленте', type: Object })
	@ApiNotFoundResponse({ description: 'Комментарий не найден, удалён или скрыт' })
	public async thread(
		@Param('id', ParseUUIDPipe) id: string,
		@CurrentUser() user?: JwtPayload,
	): Promise<CommentThreadView> {
		return this.getCommentThread.execute(id, user ? toActor(user) : null);
	}

	@Post('comments/:id/replies')
	@Throttle(WRITE_THROTTLE)
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Ответить на комментарий',
		description: 'Ответ встаёт в ветку корня; автору исходного комментария — уведомление',
	})
	@ApiCreatedResponse({ description: 'Созданный ответ', type: Object })
	@ApiConflictResponse({ description: 'Комментарий удалён или скрыт' })
	public async reply(
		@Param('id', ParseUUIDPipe) id: string,
		@Body() dto: CommentBodyDto,
		@CurrentUser() user: JwtPayload,
	): Promise<CommentView> {
		return this.replyToComment.execute(id, toActor(user), dto.body);
	}

	@Patch('comments/:id')
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'Изменить свой комментарий' })
	@ApiOkResponse({ description: 'Комментарий с пометкой editedAt', type: Object })
	@ApiForbiddenResponse({ description: 'Не автор или комментарий удалён' })
	public async edit(
		@Param('id', ParseUUIDPipe) id: string,
		@Body() dto: CommentBodyDto,
		@CurrentUser() user: JwtPayload,
	): Promise<CommentView> {
		return this.editComment.execute(id, toActor(user), dto.body);
	}

	@Delete('comments/:id')
	@HttpCode(HttpStatus.OK)
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Удалить свой или скрыть чужой (админ) комментарий',
		description: 'comment: null — комментарий пропал из ленты; иначе — заглушка ветки',
	})
	@ApiOkResponse({ description: '{ comment }', type: Object })
	@ApiForbiddenResponse({ description: 'Недостаточно прав' })
	public async remove(
		@Param('id', ParseUUIDPipe) id: string,
		@CurrentUser() user: JwtPayload,
	): Promise<RemoveCommentResult> {
		return this.removeComment.execute(id, toActor(user));
	}

	@Post('comments/:id/restore')
	@HttpCode(HttpStatus.OK)
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'Вернуть скрытый комментарий (админ)' })
	@ApiOkResponse({ description: 'Восстановленный комментарий', type: Object })
	@ApiForbiddenResponse({ description: 'Только админ и только скрытый комментарий' })
	public async restore(
		@Param('id', ParseUUIDPipe) id: string,
		@CurrentUser() user: JwtPayload,
	): Promise<CommentView> {
		return this.restoreComment.execute(id, toActor(user));
	}

	@Put('comments/:id/like')
	@HttpCode(HttpStatus.OK)
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'Лайкнуть комментарий' })
	@ApiOkResponse({ description: '{ likesCount, likedByMe }', type: Object })
	@ApiConflictResponse({ description: 'Комментарий удалён или скрыт' })
	public async like(
		@Param('id', ParseUUIDPipe) id: string,
		@CurrentUser() user: JwtPayload,
	): Promise<CommentLikeSummary> {
		return this.setCommentLike.execute(id, toActor(user), true);
	}

	@Delete('comments/:id/like')
	@HttpCode(HttpStatus.OK)
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'Снять лайк с комментария' })
	@ApiOkResponse({ description: '{ likesCount, likedByMe }', type: Object })
	public async unlike(
		@Param('id', ParseUUIDPipe) id: string,
		@CurrentUser() user: JwtPayload,
	): Promise<CommentLikeSummary> {
		return this.setCommentLike.execute(id, toActor(user), false);
	}
}
