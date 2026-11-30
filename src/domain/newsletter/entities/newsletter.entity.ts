export const NEWSLETTER_LOCALES = ['ru', 'en', 'zh'] as const;
export type NewsletterLocale = (typeof NEWSLETTER_LOCALES)[number];

export type NewsletterStatus = 'PENDING' | 'CONFIRMED' | 'UNSUBSCRIBED';
export type NewsletterCampaignStatus = 'SENDING' | 'SENT' | 'FAILED';

export interface NewsletterSubscriber {
	readonly id: string;
	readonly email: string;
	readonly status: NewsletterStatus;
	readonly locale: NewsletterLocale;
	readonly userId: string | null;
	readonly confirmTokenHash: string | null;
	readonly confirmTokenExpiresAt: Date | null;
	readonly confirmationSentAt: Date | null;
	readonly consentAt: Date;
	readonly confirmedAt: Date | null;
	readonly unsubscribedAt: Date | null;
}

/** Новая подписка или повторная (после отписки / устаревшей ссылки) — всегда PENDING */
export interface PendingSubscription {
	readonly email: string;
	readonly locale: NewsletterLocale;
	readonly userId: string | null;
	readonly confirmTokenHash: string;
	readonly confirmTokenExpiresAt: Date;
	readonly confirmationSentAt: Date;
	readonly consentAt: Date;
}

export interface SubscribeInput {
	readonly email: string;
	readonly locale: string;
	readonly userId: string | null;
}

/**
 * Ответ на подписку одинаковый для нового, уже подписанного и ожидающего адреса:
 * по форме нельзя проверить, подписан ли чужой email.
 */
export interface SubscribeResult {
	readonly status: 'CONFIRMATION_SENT';
}

export interface ConfirmResult {
	readonly status: 'CONFIRMED';
}

export interface UnsubscribeResult {
	readonly status: 'UNSUBSCRIBED';
}

export interface NewsletterRecipient {
	readonly id: string;
	readonly email: string;
	readonly locale: NewsletterLocale;
}

export interface NewsletterCampaign {
	readonly id: string;
	readonly subject: string;
	readonly body: string;
	readonly status: NewsletterCampaignStatus;
	readonly recipientsTotal: number;
	readonly sentCount: number;
	readonly failedCount: number;
	readonly cursor: string | null;
	readonly lastError: string | null;
	readonly createdAt: Date;
	readonly finishedAt: Date | null;
}

export interface NewCampaign {
	readonly subject: string;
	readonly body: string;
	readonly recipientsTotal: number;
	readonly createdById: string;
	readonly createdAt: Date;
}

/** Ответ API: без тела письма и курсора — они не нужны списку выпусков */
export interface NewsletterCampaignView {
	readonly id: string;
	readonly subject: string;
	readonly status: NewsletterCampaignStatus;
	readonly recipientsTotal: number;
	readonly sentCount: number;
	readonly failedCount: number;
	readonly lastError: string | null;
	readonly createdAt: string;
	readonly finishedAt: string | null;
}

export interface NewsletterCounts {
	readonly pending: number;
	readonly confirmed: number;
	readonly unsubscribed: number;
}

export interface NewsletterSummary {
	readonly subscribers: NewsletterCounts;
	readonly campaigns: readonly NewsletterCampaignView[];
	/** false — SMTP не настроен: письма пишутся в лог сервера, а не уходят людям */
	readonly deliveryConfigured: boolean;
}

export type NewsletterActorRole = 'USER' | 'ADMIN';

export interface NewsletterActor {
	readonly id: string;
	readonly role: NewsletterActorRole;
}

export interface CampaignDraft {
	readonly subject: string;
	readonly body: string;
}

/** Ссылки в письмах и адрес сайта — из конфигурации, домен их только собирает */
export interface NewsletterSettings {
	/** CLIENT_URL: https://ngalg.dev */
	readonly siteUrl: string;
	/** Ключ HMAC для ссылок отписки */
	readonly secret: string;
	readonly deliveryConfigured: boolean;
	/**
	 * Куда слать тестовое письмо выпуска (SUPPORT_EMAIL — почта владельца). Почту
	 * пользователей и админа сайт не хранит; null — тестовое письмо недоступно
	 */
	readonly testRecipient: string | null;
}

/** Итог одного шага фоновой отправки выпуска */
export type CampaignStepResult = 'SENT_BATCH' | 'FINISHED' | 'FAILED' | 'BUSY' | 'NOT_ACTIVE';
