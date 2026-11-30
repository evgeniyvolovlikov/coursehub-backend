import {
	Body,
	Controller,
	Get,
	HttpCode,
	HttpStatus,
	Post,
	Query,
	Req,
	UseGuards,
} from '@nestjs/common';
import {
	ApiBearerAuth,
	ApiForbiddenResponse,
	ApiNoContentResponse,
	ApiOkResponse,
	ApiOperation,
	ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import type { Request } from 'express';

import { CurrentUser } from '@app/auth/decorators/current-user.decorator';
import { Public } from '@app/auth/decorators/public.decorator';
import { Roles } from '@app/auth/decorators/roles.decorator';
import { OptionalJwtAuthGuard } from '@app/auth/guards/optional-jwt-auth.guard';
import { RolesGuard } from '@app/auth/guards/roles.guard';
import type { JwtPayload } from '@app/auth/strategies/jwt.strategy';

import type { AnalyticsSummary } from '@domain/analytics/entities/analytics.entity';
import {
	GetAnalyticsSummaryUseCase,
	TrackEventsUseCase,
} from '@domain/analytics/use-cases/analytics.use-cases';

import { AppConfig } from '@shared/config/app-config.service';

import { AnalyticsSummaryQueryDto } from './dto/analytics-summary-query.dto';
import { TrackEventsDto } from './dto/track-events.dto';

/** Клиент шлёт пачку раз в ~10 с и при уходе со страницы: 60 в минуту — с запасом */
const TRACK_THROTTLE = { default: { limit: 60, ttl: 60_000 } };
const MAX_USER_AGENT_LENGTH = 512;

const hostOf = (url: string): string | null => {
	try {
		return new URL(url).hostname;
	} catch {
		return null;
	}
};

/**
 * Своя аналитика. Приём событий — публичный (гости тоже считаются), но без cookie:
 * посетитель — суточный хэш IP и User-Agent, сами они не сохраняются.
 * Дашборд — только админу.
 */
@ApiTags('Analytics')
@Controller('analytics')
export class AnalyticsController {
	private readonly ownHost: string | null;

	public constructor(
		private readonly trackEvents: TrackEventsUseCase,
		private readonly getSummary: GetAnalyticsSummaryUseCase,
		config: AppConfig,
	) {
		this.ownHost = hostOf(config.http.clientUrl);
	}

	@Post('events')
	@Public()
	@UseGuards(OptionalJwtAuthGuard)
	@HttpCode(HttpStatus.NO_CONTENT)
	@Throttle(TRACK_THROTTLE)
	@ApiOperation({
		summary: 'Принять пачку событий',
		description: 'До 20 событий. Некорректные события молча отбрасываются',
	})
	@ApiNoContentResponse({ description: 'Принято' })
	public async track(
		@Body() dto: TrackEventsDto,
		@Req() req: Request,
		@CurrentUser() user?: JwtPayload,
	): Promise<void> {
		await this.trackEvents.execute(dto.events, {
			userId: user?.sub ?? null,
			role: user?.role ?? null,
			ip: req.ip ?? null,
			userAgent: req.get('user-agent')?.slice(0, MAX_USER_AGENT_LENGTH) ?? null,
			ownHost: this.ownHost,
		});
	}

	@Get('summary')
	@UseGuards(RolesGuard)
	@Roles('ADMIN')
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Дашборд аналитики',
		description: 'Трафик по дням, воронка, топ страниц, уроков и источников за N дней',
	})
	@ApiOkResponse({ description: 'Сводка', type: Object })
	@ApiForbiddenResponse({ description: 'Только админ' })
	public async summary(
		@Query() query: AnalyticsSummaryQueryDto,
		@CurrentUser() user: JwtPayload,
	): Promise<AnalyticsSummary> {
		return this.getSummary.execute(user.role, query.days);
	}
}
