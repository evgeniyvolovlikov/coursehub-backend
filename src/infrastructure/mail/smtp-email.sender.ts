import { Logger, type OnModuleDestroy } from '@nestjs/common';

import { type Transporter, createTransport } from 'nodemailer';

import type { IEmailSender, OutgoingEmail } from '@domain/shared/email-sender.port';

import type { MailConfig } from '@shared/config/app-config.service';

/** Ответ SMTP-сервера ждём не дольше: зависший провайдер не держит запрос подписки */
const SMTP_TIMEOUT_MS = 15_000;

/**
 * Отправка через SMTP (nodemailer) — подходит любому провайдеру. Пул соединений:
 * выпуск рассылки не открывает новое TLS-соединение на каждое письмо.
 */
export class SmtpEmailSender implements IEmailSender, OnModuleDestroy {
	private readonly logger = new Logger(SmtpEmailSender.name);
	private readonly transporter: Transporter;

	public constructor(private readonly config: Readonly<MailConfig> & { host: string }) {
		this.transporter = createTransport({
			host: config.host,
			port: config.port,
			// 465 — TLS с первого байта; 587 — STARTTLS обязателен (без шифрования не шлём);
			// другие порты (Mailpit 1025 локально) — без требования TLS
			secure: config.port === 465,
			requireTLS: config.port === 587,
			auth: config.user ? { user: config.user, pass: config.password ?? '' } : undefined,
			pool: true,
			maxConnections: 2,
			connectionTimeout: SMTP_TIMEOUT_MS,
			greetingTimeout: SMTP_TIMEOUT_MS,
			socketTimeout: SMTP_TIMEOUT_MS,
		});
		this.logger.log(
			`Почта: SMTP ${config.host}:${config.port}, отправитель ${config.from}`,
		);
	}

	public async send(email: OutgoingEmail): Promise<void> {
		await this.transporter.sendMail({
			from: this.config.from,
			to: email.to,
			subject: email.subject,
			text: email.text,
			html: email.html,
			headers: email.headers ? { ...email.headers } : undefined,
		});
	}

	public onModuleDestroy(): void {
		this.transporter.close();
	}
}
