import {
	Body,
	Controller,
	Get,
	HttpCode,
	HttpStatus,
	Param,
	ParseUUIDPipe,
	Post,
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
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { CurrentUser } from '@app/auth/decorators/current-user.decorator';
import { Roles } from '@app/auth/decorators/roles.decorator';
import { RolesGuard } from '@app/auth/guards/roles.guard';
import type { JwtPayload } from '@app/auth/strategies/jwt.strategy';

import type {
	AdminSupportTicketView,
	SupportActor,
	SupportReplyResult,
	SupportStatus,
	SupportTicketPage,
	SupportTicketView,
} from '@domain/support/entities/support.entity';
import {
	CloseSupportTicketUseCase,
	CreateSupportTicketUseCase,
	ListMySupportTicketsUseCase,
	ListSupportTicketsUseCase,
	ReplyToSupportTicketUseCase,
} from '@domain/support/use-cases/support.use-cases';

import {
	CreateSupportTicketDto,
	ListSupportTicketsQueryDto,
	ReplySupportTicketDto,
} from './dto/support.dto';

/** Каждое обращение — письмо в поддержку: жёсткий лимит (плюс MAX_OPEN_PER_USER в домене) */
const CREATE_THROTTLE = { default: { limit: 5, ttl: 60 * 60_000 } };
const REPLY_THROTTLE = { default: { limit: 30, ttl: 60_000 } };

const toActor = (user: JwtPayload): SupportActor => ({ id: user.sub, role: user.role });

/**
 * Обращения в поддержку. Пользователь пишет из профиля и видит ответы там же;
 * админ разбирает очередь, отвечает (письмо пользователю) и закрывает.
 */
@ApiTags('Support')
@ApiBearerAuth('access-token')
@Controller('support/tickets')
export class SupportController {
	public constructor(
		private readonly createTicket: CreateSupportTicketUseCase,
		private readonly listMine: ListMySupportTicketsUseCase,
		private readonly listTickets: ListSupportTicketsUseCase,
		private readonly replyToTicket: ReplyToSupportTicketUseCase,
		private readonly closeTicket: CloseSupportTicketUseCase,
	) {}

	@Post()
	@HttpCode(HttpStatus.CREATED)
	@Throttle(CREATE_THROTTLE)
	@ApiOperation({
		summary: 'Написать в поддержку',
		description: 'Сохраняет обращение и отправляет уведомление на SUPPORT_EMAIL',
	})
	@ApiCreatedResponse({ description: 'Обращение', type: Object })
	@ApiBadRequestResponse({ description: 'Тема или текст не прошли проверку' })
	@ApiConflictResponse({ description: 'Уже 3 обращения без ответа' })
	public async create(
		@Body() dto: CreateSupportTicketDto,
		@CurrentUser() user: JwtPayload,
	): Promise<SupportTicketView> {
		return this.createTicket.execute(toActor(user), dto);
	}

	@Get('me')
	@ApiOperation({ summary: 'Мои обращения и ответы на них (последние 20)' })
	@ApiOkResponse({ description: 'Обращения, новые сверху', type: Object, isArray: true })
	public async mine(@CurrentUser() user: JwtPayload): Promise<SupportTicketView[]> {
		return this.listMine.execute(toActor(user));
	}

	@Get()
	@UseGuards(RolesGuard)
	@Roles('ADMIN')
	@ApiOperation({ summary: 'Очередь обращений (админ)' })
	@ApiOkResponse({ description: '{ items, counts }', type: Object })
	@ApiForbiddenResponse({ description: 'Только админ' })
	public async list(
		@Query() query: ListSupportTicketsQueryDto,
		@CurrentUser() user: JwtPayload,
	): Promise<SupportTicketPage> {
		return this.listTickets.execute(
			toActor(user),
			(query.status as SupportStatus | undefined) ?? null,
		);
	}

	@Post(':id/reply')
	@UseGuards(RolesGuard)
	@Roles('ADMIN')
	@HttpCode(HttpStatus.OK)
	@Throttle(REPLY_THROTTLE)
	@ApiOperation({
		summary: 'Ответить на обращение (админ)',
		description:
			'Ответ сохраняется и уходит пользователю письмом; emailSent — ушло ли письмо',
	})
	@ApiOkResponse({ description: '{ ticket, emailSent }', type: Object })
	@ApiNotFoundResponse({ description: 'Нет такого обращения' })
	@ApiConflictResponse({ description: 'Обращение закрыто' })
	@ApiForbiddenResponse({ description: 'Только админ' })
	public async reply(
		@Param('id', ParseUUIDPipe) id: string,
		@Body() dto: ReplySupportTicketDto,
		@CurrentUser() user: JwtPayload,
	): Promise<SupportReplyResult> {
		return this.replyToTicket.execute(toActor(user), id, dto.reply);
	}

	@Post(':id/close')
	@UseGuards(RolesGuard)
	@Roles('ADMIN')
	@HttpCode(HttpStatus.OK)
	@ApiOperation({ summary: 'Закрыть обращение (админ)' })
	@ApiOkResponse({ description: 'Обращение', type: Object })
	@ApiNotFoundResponse({ description: 'Нет такого обращения' })
	@ApiForbiddenResponse({ description: 'Только админ' })
	public async close(
		@Param('id', ParseUUIDPipe) id: string,
		@CurrentUser() user: JwtPayload,
	): Promise<AdminSupportTicketView> {
		return this.closeTicket.execute(toActor(user), id);
	}
}
