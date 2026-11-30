import { Logger } from '@nestjs/common';

import type { IEmailSender, OutgoingEmail } from '@domain/shared/email-sender.port';

/**
 * SMTP не настроен: письмо не уходит, а пишется в лог. Локально так видна ссылка
 * подтверждения — подписку можно проверить без почтового сервиса.
 *
 * В production — ОШИБКА отправки, а не тихий успех: иначе выпуск рассылки считался бы
 * отправленным (SENT, без «Продолжить»), а подписка отвечала бы «письмо отправлено»,
 * хотя никто ничего не получил. Текст письма (в нём токены) в лог не пишется.
 */
export class LogEmailSender implements IEmailSender {
	private readonly logger = new Logger('Mail');

	public constructor(private readonly isProduction: boolean) {
		this.logger.warn(
			'SMTP_HOST не задан: письма НЕ отправляются' +
				(isProduction ? '.' : ', а выводятся в этот лог.'),
		);
	}

	public async send(email: OutgoingEmail): Promise<void> {
		if (this.isProduction) {
			this.logger.warn(`Письмо «${email.subject}» не отправлено: SMTP не настроен`);
			throw new Error('SMTP не настроен (SMTP_HOST): письмо не отправлено');
		}
		this.logger.log(`✉ ${email.to} · ${email.subject}\n${email.text}`);
	}
}
