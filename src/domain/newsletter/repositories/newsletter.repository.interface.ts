import type {
	NewCampaign,
	NewsletterCampaign,
	NewsletterCampaignStatus,
	NewsletterCounts,
	NewsletterRecipient,
	NewsletterSubscriber,
	PendingSubscription,
} from '../entities/newsletter.entity';

export interface CampaignProgress {
	/** id последнего обработанного получателя */
	readonly cursor: string;
	readonly sent: boolean;
}

export interface INewsletterRepository {
	findByEmail(email: string): Promise<NewsletterSubscriber | null>;
	findById(id: string): Promise<NewsletterSubscriber | null>;
	findByConfirmTokenHash(hash: string): Promise<NewsletterSubscriber | null>;
	/**
	 * Создать или перевести существующую подписку в PENDING с новым токеном.
	 * userId существующей подписки не затирается значением null.
	 */
	upsertPending(data: PendingSubscription): Promise<NewsletterSubscriber>;
	markConfirmed(id: string, at: Date): Promise<void>;
	/** Токен подтверждения сбрасывается: старая ссылка больше не подписывает снова */
	markUnsubscribed(id: string, at: Date): Promise<void>;
	countByStatus(): Promise<NewsletterCounts>;

	/** Подтверждённые подписчики с id > afterId по возрастанию id */
	confirmedAfter(afterId: string | null, limit: number): Promise<NewsletterRecipient[]>;

	createCampaign(data: NewCampaign): Promise<NewsletterCampaign>;
	findCampaign(id: string): Promise<NewsletterCampaign | null>;
	listCampaigns(limit: number): Promise<NewsletterCampaign[]>;
	findSendingCampaignIds(): Promise<string[]>;
	/**
	 * Атомарно взять аренду выпуска в статусе SENDING: true — аренда наша.
	 * Свободна, если lockedUntil пуст или в прошлом.
	 */
	claimCampaign(id: string, now: Date, lockedUntil: Date): Promise<boolean>;
	/**
	 * Отпустить аренду после шага — только если она всё ещё наша (lockedUntil совпадает):
	 * следующий шаг любого инстанса возьмёт её снова.
	 */
	releaseCampaign(id: string, lockedUntil: Date): Promise<void>;
	/** Продлить свою аренду: true — продлена, false — её уже взял другой инстанс */
	renewCampaign(id: string, current: Date, next: Date): Promise<boolean>;
	/** Сдвинуть курсор и увеличить sentCount или failedCount */
	recordProgress(id: string, progress: CampaignProgress): Promise<void>;
	finishCampaign(
		id: string,
		status: Extract<NewsletterCampaignStatus, 'SENT' | 'FAILED'>,
		at: Date,
		lastError: string | null,
	): Promise<void>;
	/** FAILED → SENDING с того же курсора; аренда снимается */
	reopenCampaign(id: string): Promise<void>;
}
