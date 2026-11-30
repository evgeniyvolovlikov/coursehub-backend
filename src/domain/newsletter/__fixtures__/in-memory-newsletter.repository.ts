import type { IEmailSender, OutgoingEmail } from '@domain/shared/email-sender.port';

import type {
	NewCampaign,
	NewsletterCampaign,
	NewsletterCampaignStatus,
	NewsletterCounts,
	NewsletterRecipient,
	NewsletterSubscriber,
	PendingSubscription,
} from '../entities/newsletter.entity';
import type {
	CampaignProgress,
	INewsletterRepository,
} from '../repositories/newsletter.repository.interface';

interface CampaignRow extends NewsletterCampaign {
	lockedUntil: Date | null;
}

export class InMemoryNewsletterRepository implements INewsletterRepository {
	public readonly subscribers = new Map<string, NewsletterSubscriber>();
	public readonly campaigns = new Map<string, CampaignRow>();
	private seq = 0;

	public async findByEmail(email: string): Promise<NewsletterSubscriber | null> {
		return [...this.subscribers.values()].find((s) => s.email === email) ?? null;
	}

	public async findById(id: string): Promise<NewsletterSubscriber | null> {
		return this.subscribers.get(id) ?? null;
	}

	public async findByConfirmTokenHash(hash: string): Promise<NewsletterSubscriber | null> {
		return [...this.subscribers.values()].find((s) => s.confirmTokenHash === hash) ?? null;
	}

	public async upsertPending(data: PendingSubscription): Promise<NewsletterSubscriber> {
		const existing = await this.findByEmail(data.email);
		const row: NewsletterSubscriber = {
			id: existing?.id ?? this.nextId('sub'),
			email: data.email,
			status: 'PENDING',
			locale: data.locale,
			userId: data.userId ?? existing?.userId ?? null,
			confirmTokenHash: data.confirmTokenHash,
			confirmTokenExpiresAt: data.confirmTokenExpiresAt,
			confirmationSentAt: data.confirmationSentAt,
			consentAt: data.consentAt,
			confirmedAt: null,
			unsubscribedAt: null,
		};
		this.subscribers.set(row.id, row);
		return row;
	}

	public async markConfirmed(id: string, at: Date): Promise<void> {
		const row = this.subscribers.get(id);
		if (row) this.subscribers.set(id, { ...row, status: 'CONFIRMED', confirmedAt: at });
	}

	public async markUnsubscribed(id: string, at: Date): Promise<void> {
		const row = this.subscribers.get(id);
		if (row) {
			this.subscribers.set(id, {
				...row,
				status: 'UNSUBSCRIBED',
				unsubscribedAt: at,
				confirmTokenHash: null,
				confirmTokenExpiresAt: null,
			});
		}
	}

	public async countByStatus(): Promise<NewsletterCounts> {
		const all = [...this.subscribers.values()];
		const count = (status: NewsletterSubscriber['status']): number =>
			all.filter((s) => s.status === status).length;
		return {
			pending: count('PENDING'),
			confirmed: count('CONFIRMED'),
			unsubscribed: count('UNSUBSCRIBED'),
		};
	}

	public async confirmedAfter(
		afterId: string | null,
		limit: number,
	): Promise<NewsletterRecipient[]> {
		return [...this.subscribers.values()]
			.filter((s) => s.status === 'CONFIRMED' && (afterId === null || s.id > afterId))
			.sort((a, b) => (a.id < b.id ? -1 : 1))
			.slice(0, limit)
			.map(({ id, email, locale }) => ({ id, email, locale }));
	}

	public async createCampaign(data: NewCampaign): Promise<NewsletterCampaign> {
		const row: CampaignRow = {
			id: this.nextId('cmp'),
			subject: data.subject,
			body: data.body,
			status: 'SENDING',
			recipientsTotal: data.recipientsTotal,
			sentCount: 0,
			failedCount: 0,
			cursor: null,
			lastError: null,
			createdAt: data.createdAt,
			finishedAt: null,
			lockedUntil: null,
		};
		this.campaigns.set(row.id, row);
		return row;
	}

	public async findCampaign(id: string): Promise<NewsletterCampaign | null> {
		return this.campaigns.get(id) ?? null;
	}

	public async listCampaigns(limit: number): Promise<NewsletterCampaign[]> {
		return [...this.campaigns.values()]
			.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
			.slice(0, limit);
	}

	public async findSendingCampaignIds(): Promise<string[]> {
		return [...this.campaigns.values()]
			.filter((c) => c.status === 'SENDING')
			.map((c) => c.id);
	}

	public async claimCampaign(id: string, now: Date, lockedUntil: Date): Promise<boolean> {
		const row = this.campaigns.get(id);
		if (!row || row.status !== 'SENDING') return false;
		if (row.lockedUntil && row.lockedUntil.getTime() > now.getTime()) return false;
		this.campaigns.set(id, { ...row, lockedUntil });
		return true;
	}

	public async releaseCampaign(id: string, lockedUntil: Date): Promise<void> {
		const row = this.campaigns.get(id);
		if (row && row.lockedUntil?.getTime() === lockedUntil.getTime()) {
			this.campaigns.set(id, { ...row, lockedUntil: null });
		}
	}

	public async renewCampaign(id: string, current: Date, next: Date): Promise<boolean> {
		const row = this.campaigns.get(id);
		if (!row || row.lockedUntil?.getTime() !== current.getTime()) return false;
		this.campaigns.set(id, { ...row, lockedUntil: next });
		return true;
	}

	public async recordProgress(id: string, progress: CampaignProgress): Promise<void> {
		const row = this.campaigns.get(id);
		if (!row) return;
		this.campaigns.set(id, {
			...row,
			cursor: progress.cursor,
			sentCount: row.sentCount + (progress.sent ? 1 : 0),
			failedCount: row.failedCount + (progress.sent ? 0 : 1),
		});
	}

	public async finishCampaign(
		id: string,
		status: Extract<NewsletterCampaignStatus, 'SENT' | 'FAILED'>,
		at: Date,
		lastError: string | null,
	): Promise<void> {
		const row = this.campaigns.get(id);
		if (row) {
			this.campaigns.set(id, {
				...row,
				status,
				finishedAt: at,
				lastError,
				lockedUntil: null,
			});
		}
	}

	public async reopenCampaign(id: string): Promise<void> {
		const row = this.campaigns.get(id);
		if (row) {
			this.campaigns.set(id, {
				...row,
				status: 'SENDING',
				finishedAt: null,
				lastError: null,
				lockedUntil: null,
			});
		}
	}

	/** Подтверждённый подписчик для тестов выпусков */
	public addConfirmed(id: string, email: string, locale: 'ru' | 'en' | 'zh' = 'ru'): void {
		const at = new Date('2026-10-01T00:00:00.000Z');
		this.subscribers.set(id, {
			id,
			email,
			status: 'CONFIRMED',
			locale,
			userId: null,
			confirmTokenHash: null,
			confirmTokenExpiresAt: null,
			confirmationSentAt: at,
			consentAt: at,
			confirmedAt: at,
			unsubscribedAt: null,
		});
	}

	private nextId(prefix: string): string {
		this.seq += 1;
		return `${prefix}-${String(this.seq).padStart(4, '0')}`;
	}
}

/** Почта для тестов: копит письма; failWhen — какие адреса «не принимаются» */
export class FakeEmailSender implements IEmailSender {
	public readonly sent: OutgoingEmail[] = [];

	public constructor(
		private readonly failWhen: (email: OutgoingEmail) => boolean = () => false,
	) {}

	public async send(email: OutgoingEmail): Promise<void> {
		if (this.failWhen(email)) throw new Error(`SMTP 550 rejected ${email.to}`);
		this.sent.push(email);
	}
}
