import { Module } from '@nestjs/common';

import { EMAIL_SENDER_TOKEN } from '@domain/shared/email-sender.port';
import { DOMAIN_LOGGER } from '@domain/shared/logger.port';
import { SUPPORT_REPOSITORY_TOKEN } from '@domain/shared/repository-tokens';
import type { SupportSettings } from '@domain/support/entities/support.entity';
import {
	CloseSupportTicketUseCase,
	CreateSupportTicketUseCase,
	ListMySupportTicketsUseCase,
	ListSupportTicketsUseCase,
	ReplyToSupportTicketUseCase,
} from '@domain/support/use-cases/support.use-cases';

import { MailModule } from '@infrastructure/mail/mail.module';
import { PrismaSupportRepository } from '@infrastructure/support/repositories/prisma-support.repository';

import { AppConfig } from '@shared/config/app-config.service';

import { provideUseCase } from '../app.providers';
import { SupportController } from './support.controller';

const SUPPORT_SETTINGS = Symbol('SUPPORT_SETTINGS');

/** Обращения в поддержку: форма в профиле, очередь и ответы в админке, письма */
@Module({
	imports: [MailModule],
	controllers: [SupportController],
	providers: [
		{ provide: SUPPORT_REPOSITORY_TOKEN, useClass: PrismaSupportRepository },
		{
			provide: SUPPORT_SETTINGS,
			useFactory: (config: AppConfig): SupportSettings => ({
				supportEmail: config.support.email,
				siteUrl: config.http.clientUrl,
			}),
			inject: [AppConfig],
		},
		provideUseCase(
			CreateSupportTicketUseCase,
			SUPPORT_REPOSITORY_TOKEN,
			EMAIL_SENDER_TOKEN,
			SUPPORT_SETTINGS,
			DOMAIN_LOGGER,
		),
		provideUseCase(ListMySupportTicketsUseCase, SUPPORT_REPOSITORY_TOKEN),
		provideUseCase(ListSupportTicketsUseCase, SUPPORT_REPOSITORY_TOKEN),
		provideUseCase(
			ReplyToSupportTicketUseCase,
			SUPPORT_REPOSITORY_TOKEN,
			EMAIL_SENDER_TOKEN,
			SUPPORT_SETTINGS,
			DOMAIN_LOGGER,
		),
		provideUseCase(CloseSupportTicketUseCase, SUPPORT_REPOSITORY_TOKEN),
	],
})
export class SupportModule {}
