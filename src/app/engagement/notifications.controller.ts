import {
	Controller,
	Get,
	HttpCode,
	HttpStatus,
	Param,
	ParseUUIDPipe,
	Post,
	Query,
} from '@nestjs/common';
import {
	ApiBearerAuth,
	ApiOkResponse,
	ApiOperation,
	ApiTags,
	ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';

import { CurrentUser } from '@app/auth/decorators/current-user.decorator';
import type { JwtPayload } from '@app/auth/strategies/jwt.strategy';

import type {
	CommentPage,
	EngagementActor,
	NotificationView,
	UnreadNotificationsCount,
} from '@domain/engagement/entities/engagement.entity';
import {
	GetUnreadNotificationsCountUseCase,
	ListNotificationsUseCase,
	MarkNotificationsReadUseCase,
} from '@domain/engagement/use-cases/notifications.use-cases';

import { CommentPageQueryDto } from './dto/comment-page-query.dto';

const toActor = (user: JwtPayload): EngagementActor => ({ id: user.sub, role: user.role });

/**
 * Уведомления «вам ответили» (колокольчик в шапке). Только вошедшим и только свои:
 * пользователь берётся из токена, id чужого уведомления ничего не меняет.
 * Уведомления об удалённых и скрытых ответах не показываются и не считаются.
 */
@ApiTags('Notifications')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ description: 'Только для вошедших' })
@Controller('notifications')
export class NotificationsController {
	public constructor(
		private readonly listNotifications: ListNotificationsUseCase,
		private readonly getUnreadCount: GetUnreadNotificationsCountUseCase,
		private readonly markRead: MarkNotificationsReadUseCase,
	) {}

	@Get()
	@ApiOperation({
		summary: 'Мои уведомления',
		description: 'Новые сверху, курсор как у ленты',
	})
	@ApiOkResponse({ description: '{ items, nextCursor }', type: Object })
	public async list(
		@Query() query: CommentPageQueryDto,
		@CurrentUser() user: JwtPayload,
	): Promise<CommentPage<NotificationView>> {
		return this.listNotifications.execute(toActor(user), query);
	}

	// Клиент опрашивает раз в минуту из каждой открытой вкладки — общий лимит не тратим
	@Get('unread-count')
	@SkipThrottle()
	@ApiOperation({ summary: 'Число непрочитанных' })
	@ApiOkResponse({ description: '{ unreadCount }', type: Object })
	public async unreadCount(
		@CurrentUser() user: JwtPayload,
	): Promise<UnreadNotificationsCount> {
		return this.getUnreadCount.execute(toActor(user));
	}

	@Post('read-all')
	@HttpCode(HttpStatus.OK)
	@ApiOperation({ summary: 'Прочитать все' })
	@ApiOkResponse({ description: '{ unreadCount: 0 }', type: Object })
	public async readAll(@CurrentUser() user: JwtPayload): Promise<UnreadNotificationsCount> {
		return this.markRead.execute(toActor(user), null);
	}

	@Post(':id/read')
	@HttpCode(HttpStatus.OK)
	@ApiOperation({ summary: 'Прочитать уведомление', description: 'Идемпотентно' })
	@ApiOkResponse({ description: '{ unreadCount } после отметки', type: Object })
	public async read(
		@Param('id', ParseUUIDPipe) id: string,
		@CurrentUser() user: JwtPayload,
	): Promise<UnreadNotificationsCount> {
		return this.markRead.execute(toActor(user), id);
	}
}
