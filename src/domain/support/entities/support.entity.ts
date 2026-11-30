/**
 * Обращения в поддержку: пользователь пишет из профиля, админ отвечает из админки,
 * ответ уходит пользователю письмом и виден в профиле. Один ответ на обращение:
 * продолжение — новым обращением (так у админа одна очередь, а не переписка).
 * Свои минимальные типы, без импорта соседних доменов.
 */

export type SupportRole = 'USER' | 'ADMIN';

export interface SupportActor {
	id: string;
	role: SupportRole;
}

export const SUPPORT_CATEGORIES = ['QUESTION', 'BUG', 'ACCOUNT', 'OTHER'] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];

export const SUPPORT_STATUSES = ['OPEN', 'ANSWERED', 'CLOSED'] as const;
export type SupportStatus = (typeof SUPPORT_STATUSES)[number];

export const SUPPORT_LOCALES = ['ru', 'en', 'zh'] as const;
export type SupportLocale = (typeof SUPPORT_LOCALES)[number];

export interface SupportTicketEntity {
	id: string;
	userId: string;
	category: SupportCategory;
	subject: string;
	body: string;
	locale: SupportLocale;
	status: SupportStatus;
	reply: string | null;
	repliedAt: Date | null;
	createdAt: Date;
	updatedAt: Date;
}

export interface SupportAuthor {
	/**
	 * Почта для ответа. Почту пользователей сайт не хранит — сейчас всегда null: ответ
	 * виден только на сайте (письмо не отправляется)
	 */
	email: string | null;
	/** Имя из профиля; профиля может не быть (связь User → Profile необязательная) */
	username: string | null;
}

/** Обращение + автор: кому отвечать письмом и кого показать в админке */
export interface SupportTicketRecord {
	ticket: SupportTicketEntity;
	author: SupportAuthor;
}

export interface NewSupportTicket {
	userId: string;
	category: SupportCategory;
	subject: string;
	body: string;
	locale: SupportLocale;
}

/** Обращение в профиле пользователя */
export interface SupportTicketView {
	id: string;
	/** Короткий номер для писем и переписки: первые 8 символов id */
	number: string;
	category: SupportCategory;
	subject: string;
	body: string;
	status: SupportStatus;
	reply: string | null;
	repliedAt: Date | null;
	createdAt: Date;
}

/** Обращение в админке: с автором */
export interface AdminSupportTicketView extends SupportTicketView {
	author: SupportAuthor;
}

export interface SupportTicketPage {
	items: AdminSupportTicketView[];
	/** Сколько обращений в каждом статусе — счётчики вкладок админки */
	counts: Record<SupportStatus, number>;
}

/** Ответ админа: ушло ли письмо пользователю (SMTP мог быть недоступен) */
export interface SupportReplyResult {
	ticket: AdminSupportTicketView;
	emailSent: boolean;
}

export interface SupportSettings {
	/** Куда приходят новые обращения; null — уведомления админу не отправляются */
	supportEmail: string | null;
	/** Адрес сайта: ссылка «Мои обращения» в письме пользователю */
	siteUrl: string;
}
