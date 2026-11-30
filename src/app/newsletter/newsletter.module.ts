import { Module } from '@nestjs/common';

import type { NewsletterSettings } from '@domain/newsletter/entities/newsletter.entity';
import {
	GetNewsletterSummaryUseCase,
	ListSendingCampaignsUseCase,
	ProcessCampaignStepUseCase,
	ResumeCampaignUseCase,
	SendTestCampaignUseCase,
	StartCampaignUseCase,
} from '@domain/newsletter/use-cases/campaign.use-cases';
import {
	ConfirmSubscriptionUseCase,
	SubscribeUseCase,
	UnsubscribeUseCase,
} from '@domain/newsletter/use-cases/subscription.use-cases';
import { EMAIL_SENDER_TOKEN, type IEmailSender } from '@domain/shared/email-sender.port';
import { DOMAIN_LOGGER } from '@domain/shared/logger.port';
import { NEWSLETTER_REPOSITORY_TOKEN } from '@domain/shared/repository-tokens';

import { MailModule } from '@infrastructure/mail/mail.module';
import { PrismaNewsletterRepository } from '@infrastructure/newsletter/repositories/prisma-newsletter.repository';

import { AppConfig } from '@shared/config/app-config.service';

import { provideUseCase } from '../app.providers';
import { NewsletterCampaignRunner } from './newsletter-campaign.runner';
import { NewsletterController } from './newsletter.controller';

const NEWSLETTER_SETTINGS = Symbol('NEWSLETTER_SETTINGS');
const NEWSLETTER_SEND_INTERVAL = Symbol('NEWSLETTER_SEND_INTERVAL');

/** Рассылка (этап 15): подписка с подтверждением, отписка, выпуски для админа */
@Module({
	imports: [MailModule],
	controllers: [NewsletterController],
	providers: [
		{ provide: NEWSLETTER_REPOSITORY_TOKEN, useClass: PrismaNewsletterRepository },
		{
			provide: NEWSLETTER_SETTINGS,
			// Отдельный секрет не заводим: JWT_SECRET длинный и случайный (проверяется в проде).
			// Сменили JWT_SECRET — старые ссылки отписки перестанут работать, отписка из
			// следующего письма — да.
			useFactory: (config: AppConfig): NewsletterSettings => ({
				siteUrl: config.http.clientUrl,
				secret: `newsletter:${config.auth.jwtSecret}`,
				deliveryConfigured: config.mail.host !== null,
				testRecipient: config.support.email,
			}),
			inject: [AppConfig],
		},
		{
			provide: NEWSLETTER_SEND_INTERVAL,
			useFactory: (config: AppConfig): number => config.mail.sendIntervalMs,
			inject: [AppConfig],
		},
		provideUseCase(
			SubscribeUseCase,
			NEWSLETTER_REPOSITORY_TOKEN,
			EMAIL_SENDER_TOKEN,
			NEWSLETTER_SETTINGS,
			DOMAIN_LOGGER,
		),
		provideUseCase(ConfirmSubscriptionUseCase, NEWSLETTER_REPOSITORY_TOKEN),
		provideUseCase(UnsubscribeUseCase, NEWSLETTER_REPOSITORY_TOKEN, NEWSLETTER_SETTINGS),
		provideUseCase(
			GetNewsletterSummaryUseCase,
			NEWSLETTER_REPOSITORY_TOKEN,
			NEWSLETTER_SETTINGS,
		),
		provideUseCase(SendTestCampaignUseCase, EMAIL_SENDER_TOKEN, NEWSLETTER_SETTINGS),
		provideUseCase(StartCampaignUseCase, NEWSLETTER_REPOSITORY_TOKEN, NEWSLETTER_SETTINGS),
		provideUseCase(ResumeCampaignUseCase, NEWSLETTER_REPOSITORY_TOKEN),
		provideUseCase(ListSendingCampaignsUseCase, NEWSLETTER_REPOSITORY_TOKEN),
		{
			provide: ProcessCampaignStepUseCase,
			useFactory: (
				repository: PrismaNewsletterRepository,
				sender: IEmailSender,
				settings: NewsletterSettings,
				intervalMs: number,
			): ProcessCampaignStepUseCase =>
				new ProcessCampaignStepUseCase(repository, sender, settings, intervalMs),
			inject: [
				NEWSLETTER_REPOSITORY_TOKEN,
				EMAIL_SENDER_TOKEN,
				NEWSLETTER_SETTINGS,
				NEWSLETTER_SEND_INTERVAL,
			],
		},
		NewsletterCampaignRunner,
	],
})
export class NewsletterModule {}
