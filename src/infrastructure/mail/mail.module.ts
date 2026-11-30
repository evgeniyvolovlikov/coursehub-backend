import { Module } from '@nestjs/common';

import { EMAIL_SENDER_TOKEN, type IEmailSender } from '@domain/shared/email-sender.port';

import { AppConfig } from '@shared/config/app-config.service';

import { LogEmailSender } from './log-email.sender';
import { SmtpEmailSender } from './smtp-email.sender';

/**
 * Отправка писем. SMTP_HOST задан — SMTP любого провайдера; не задан — письма
 * пишутся в лог (локальная разработка). Nest закрывает SMTP-пул при остановке
 * (onModuleDestroy у экземпляра из фабрики).
 */
@Module({
	providers: [
		{
			provide: EMAIL_SENDER_TOKEN,
			useFactory: (config: AppConfig): IEmailSender => {
				const { host } = config.mail;
				return host
					? new SmtpEmailSender({ ...config.mail, host })
					: new LogEmailSender(config.isProduction);
			},
			inject: [AppConfig],
		},
	],
	exports: [EMAIL_SENDER_TOKEN],
})
export class MailModule {}
