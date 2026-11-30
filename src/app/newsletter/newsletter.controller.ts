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
	ApiCreatedResponse,
	ApiForbiddenResponse,
	ApiNoContentResponse,
	ApiOkResponse,
	ApiOperation,
	ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { CurrentUser } from '@app/auth/decorators/current-user.decorator';
import { Public } from '@app/auth/decorators/public.decorator';
import { Roles } from '@app/auth/decorators/roles.decorator';
import { OptionalJwtAuthGuard } from '@app/auth/guards/optional-jwt-auth.guard';
import { RolesGuard } from '@app/auth/guards/roles.guard';
import type { JwtPayload } from '@app/auth/strategies/jwt.strategy';

import type {
	ConfirmResult,
	NewsletterActor,
	NewsletterCampaignView,
	NewsletterSummary,
	SubscribeResult,
	UnsubscribeResult,
} from '@domain/newsletter/entities/newsletter.entity';
import {
	GetNewsletterSummaryUseCase,
	ResumeCampaignUseCase,
	SendTestCampaignUseCase,
	StartCampaignUseCase,
} from '@domain/newsletter/use-cases/campaign.use-cases';
import {
	ConfirmSubscriptionUseCase,
	SubscribeUseCase,
	UnsubscribeUseCase,
} from '@domain/newsletter/use-cases/subscription.use-cases';

import {
	CampaignDraftDto,
	ConfirmSubscriptionDto,
	SubscribeDto,
	UnsubscribeDto,
} from './dto/newsletter.dto';
import { NewsletterCampaignRunner } from './newsletter-campaign.runner';

/** Форма подписки: письмо на каждый вызов — жёсткий лимит */
const SUBSCRIBE_THROTTLE = { default: { limit: 5, ttl: 60_000 } };
const LINK_THROTTLE = { default: { limit: 20, ttl: 60_000 } };
/**
 * One-click отписку шлют серверы почтовых провайдеров — тысячи людей с нескольких IP.
 * Подделать её нельзя (HMAC-подпись), поэтому лимит высокий.
 */
const ONE_CLICK_THROTTLE = { default: { limit: 600, ttl: 60_000 } };
const TEST_SEND_THROTTLE = { default: { limit: 10, ttl: 60_000 } };

const toActor = (user: JwtPayload): NewsletterActor => ({
	id: user.sub,
	role: user.role,
});

/**
 * Рассылка (этап 15). Подписка, подтверждение и отписка — публичные; сводка,
 * тестовое письмо и выпуски — только админу. Письма выпуска уходят в фоне.
 */
@ApiTags('Newsletter')
@Controller('newsletter')
export class NewsletterController {
	public constructor(
		private readonly subscribeUseCase: SubscribeUseCase,
		private readonly confirmUseCase: ConfirmSubscriptionUseCase,
		private readonly unsubscribeUseCase: UnsubscribeUseCase,
		private readonly getSummary: GetNewsletterSummaryUseCase,
		private readonly sendTest: SendTestCampaignUseCase,
		private readonly startCampaign: StartCampaignUseCase,
		private readonly resumeCampaign: ResumeCampaignUseCase,
		private readonly runner: NewsletterCampaignRunner,
	) {}

	@Post('subscribe')
	@Public()
	@UseGuards(OptionalJwtAuthGuard)
	@HttpCode(HttpStatus.OK)
	@Throttle(SUBSCRIBE_THROTTLE)
	@ApiOperation({
		summary: 'Подписаться на рассылку',
		description:
			'Отправляет письмо со ссылкой подтверждения. Ответ одинаковый и для уже подписанного адреса',
	})
	@ApiOkResponse({ description: '{ status: "CONFIRMATION_SENT" }', type: Object })
	@ApiBadRequestResponse({ description: 'Некорректный адрес или нет согласия' })
	public async subscribe(
		@Body() dto: SubscribeDto,
		@CurrentUser() user?: JwtPayload,
	): Promise<SubscribeResult> {
		return this.subscribeUseCase.execute({
			email: dto.email,
			locale: dto.locale ?? 'ru',
			userId: user?.sub ?? null,
		});
	}

	@Post('confirm')
	@Public()
	@HttpCode(HttpStatus.OK)
	@Throttle(LINK_THROTTLE)
	@ApiOperation({ summary: 'Подтвердить подписку по токену из письма' })
	@ApiOkResponse({ description: '{ status: "CONFIRMED" }', type: Object })
	@ApiBadRequestResponse({ description: 'Ссылка недействительна или устарела' })
	public async confirm(@Body() dto: ConfirmSubscriptionDto): Promise<ConfirmResult> {
		return this.confirmUseCase.execute(dto.token);
	}

	@Post('unsubscribe')
	@Public()
	@HttpCode(HttpStatus.OK)
	@Throttle(LINK_THROTTLE)
	@ApiOperation({ summary: 'Отписаться по ссылке из письма' })
	@ApiOkResponse({ description: '{ status: "UNSUBSCRIBED" }', type: Object })
	@ApiBadRequestResponse({ description: 'Ссылка недействительна' })
	public async unsubscribe(@Body() dto: UnsubscribeDto): Promise<UnsubscribeResult> {
		return this.unsubscribeUseCase.execute(dto.id, dto.token);
	}

	/**
	 * RFC 8058: почтовый клиент (Gmail, Яндекс, Mail.ru) по кнопке «Отписаться» шлёт
	 * POST с телом List-Unsubscribe=One-Click; id и подпись — в адресе из заголовка.
	 */
	@Post('unsubscribe/one-click')
	@Public()
	@HttpCode(HttpStatus.OK)
	@Throttle(ONE_CLICK_THROTTLE)
	@ApiOperation({ summary: 'Отписка в один клик из почтового клиента (RFC 8058)' })
	@ApiOkResponse({ description: '{ status: "UNSUBSCRIBED" }', type: Object })
	public async oneClick(@Query() query: UnsubscribeDto): Promise<UnsubscribeResult> {
		return this.unsubscribeUseCase.execute(query.id, query.token);
	}

	@Get('summary')
	@UseGuards(RolesGuard)
	@Roles('ADMIN')
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'Подписчики по статусам и последние выпуски' })
	@ApiOkResponse({ description: 'Сводка', type: Object })
	@ApiForbiddenResponse({ description: 'Только админ' })
	public async summary(@CurrentUser() user: JwtPayload): Promise<NewsletterSummary> {
		return this.getSummary.execute(toActor(user));
	}

	@Post('campaigns/test')
	@UseGuards(RolesGuard)
	@Roles('ADMIN')
	@HttpCode(HttpStatus.NO_CONTENT)
	@Throttle(TEST_SEND_THROTTLE)
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'Тестовое письмо выпуска себе' })
	@ApiNoContentResponse({ description: 'Отправлено на email админа' })
	@ApiForbiddenResponse({ description: 'Только админ' })
	public async test(
		@Body() dto: CampaignDraftDto,
		@CurrentUser() user: JwtPayload,
	): Promise<void> {
		await this.sendTest.execute(toActor(user), dto);
	}

	@Post('campaigns')
	@UseGuards(RolesGuard)
	@Roles('ADMIN')
	@HttpCode(HttpStatus.CREATED)
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Отправить выпуск всем подтверждённым подписчикам',
		description: 'Возвращает выпуск в статусе SENDING; письма уходят в фоне',
	})
	@ApiCreatedResponse({ description: 'Выпуск', type: Object })
	@ApiForbiddenResponse({ description: 'Только админ' })
	public async start(
		@Body() dto: CampaignDraftDto,
		@CurrentUser() user: JwtPayload,
	): Promise<NewsletterCampaignView> {
		const campaign = await this.startCampaign.execute(toActor(user), dto);
		this.runner.kick(campaign.id);
		return campaign;
	}

	@Post('campaigns/:id/resume')
	@UseGuards(RolesGuard)
	@Roles('ADMIN')
	@HttpCode(HttpStatus.OK)
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'Продолжить выпуск, остановленный из-за ошибок' })
	@ApiOkResponse({ description: 'Выпуск', type: Object })
	@ApiForbiddenResponse({ description: 'Только админ' })
	public async resume(
		@Param('id', ParseUUIDPipe) id: string,
		@CurrentUser() user: JwtPayload,
	): Promise<NewsletterCampaignView> {
		const campaign = await this.resumeCampaign.execute(toActor(user), id);
		this.runner.kick(campaign.id);
		return campaign;
	}
}
