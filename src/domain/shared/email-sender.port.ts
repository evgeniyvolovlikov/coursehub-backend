/**
 * Порт отправки писем для domain-слоя. Реализации — в infrastructure/mail:
 * SMTP (любой провайдер: Unisender Go, Яндекс 360, Resend, Brevo…) и «в лог» для
 * локальной разработки без почтового сервиса.
 */
export interface OutgoingEmail {
	readonly to: string;
	readonly subject: string;
	/** Текстовая версия обязательна: без неё письмо чаще попадает в спам */
	readonly text: string;
	readonly html: string;
	/** Дополнительные заголовки: List-Unsubscribe и т. п. */
	readonly headers?: Readonly<Record<string, string>>;
}

export interface IEmailSender {
	/** Бросает ошибку, если провайдер письмо не принял */
	send(email: OutgoingEmail): Promise<void>;
}

export const EMAIL_SENDER_TOKEN = Symbol('IEmailSender');
