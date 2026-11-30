import { Module } from '@nestjs/common';

import {
	GetAnalyticsSummaryUseCase,
	PurgeOldEventsUseCase,
	TrackEventsUseCase,
} from '@domain/analytics/use-cases/analytics.use-cases';
import { ANALYTICS_REPOSITORY_TOKEN } from '@domain/shared/repository-tokens';

import { PrismaAnalyticsRepository } from '@infrastructure/analytics/repositories/prisma-analytics.repository';

import { AppConfig } from '@shared/config/app-config.service';

import { provideUseCase } from '../app.providers';
import { AnalyticsCleanupService } from './analytics-cleanup.service';
import { AnalyticsController } from './analytics.controller';

/** Ключ HMAC для суточного хэша посетителя */
const ANALYTICS_SECRET = Symbol('ANALYTICS_SECRET');

/** Своя аналитика (этап 14) */
@Module({
	controllers: [AnalyticsController],
	providers: [
		{ provide: ANALYTICS_REPOSITORY_TOKEN, useClass: PrismaAnalyticsRepository },
		// Отдельный секрет не заводим: JWT_SECRET и так длинный и случайный (проверяется в проде)
		{
			provide: ANALYTICS_SECRET,
			useFactory: (config: AppConfig): string => `analytics:${config.auth.jwtSecret}`,
			inject: [AppConfig],
		},
		provideUseCase(TrackEventsUseCase, ANALYTICS_REPOSITORY_TOKEN, ANALYTICS_SECRET),
		provideUseCase(GetAnalyticsSummaryUseCase, ANALYTICS_REPOSITORY_TOKEN),
		provideUseCase(PurgeOldEventsUseCase, ANALYTICS_REPOSITORY_TOKEN),
		AnalyticsCleanupService,
	],
})
export class AnalyticsModule {}
