import type { SupportTicketEntity } from '../entities/support.entity';

/** Границы текстов — те же, что CHECK в миграции support_tickets */
export const SUPPORT_RULE = {
	SUBJECT_MIN_LENGTH: 3,
	SUBJECT_MAX_LENGTH: 120,
	BODY_MIN_LENGTH: 10,
	BODY_MAX_LENGTH: 4000,
	REPLY_MAX_LENGTH: 4000,
	/**
	 * Сколько обращений без ответа может висеть у одного пользователя. Защита очереди от
	 * дублей «а ответьте уже»: пока не ответили на три, новое не создать.
	 */
	MAX_OPEN_PER_USER: 3,
	/** «Мои обращения» в профиле — последние N */
	USER_LIST_LIMIT: 20,
	/** Страница админки */
	ADMIN_LIST_LIMIT: 50,
	/** Длина короткого номера обращения в письмах */
	NUMBER_LENGTH: 8,
} as const;

/** Пробелы по краям и лишние пустые строки (3+ подряд) не храним */
export function normalizeSupportText(text: string): string {
	return text.trim().replace(/\n{3,}/g, '\n\n');
}

/** «a1b2c3d4» — номер обращения для писем и общения с поддержкой */
export function ticketNumber(ticket: Pick<SupportTicketEntity, 'id'>): string {
	return ticket.id.replace(/-/g, '').slice(0, SUPPORT_RULE.NUMBER_LENGTH);
}
