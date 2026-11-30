import { Injectable } from '@nestjs/common';

import { Prisma } from '@prisma/client';

import type {
	NewCampaign,
	NewsletterCampaign,
	NewsletterCampaignStatus,
	NewsletterCounts,
	NewsletterLocale,
	NewsletterRecipient,
	NewsletterSubscriber,
	PendingSubscription,
} from '@domain/newsletter/entities/newsletter.entity';
import type {
	CampaignProgress,
	INewsletterRepository,
} from '@domain/newsletter/repositories/newsletter.repository.interface';
import { normalizeLocale } from '@domain/newsletter/utils/newsletter-policy';

import { PrismaService } from '../../database/prisma.service';

const SUBSCRIBER_SELECT = {
	id: true,
	email: true,
	status: true,
	locale: true,
	userId: true,
	confirmTokenHash: true,
	confirmTokenExpiresAt: true,
	confirmationSentAt: true,
	consentAt: true,
	confirmedAt: true,
	unsubscribedAt: true,
} as const satisfies Prisma.NewsletterSubscriberSelect;

const CAMPAIGN_SELECT = {
	id: true,
	subject: true,
	body: true,
	status: true,
	recipientsTotal: true,
	sentCount: true,
	failedCount: true,
	cursor: true,
	lastError: true,
	createdAt: true,
	finishedAt: true,
} as const satisfies Prisma.NewsletterCampaignSelect;

type SubscriberRow = Prisma.NewsletterSubscriberGetPayload<{
	select: typeof SUBSCRIBER_SELECT;
}>;

/** locale в БД ограничен CHECK-ом; normalizeLocale — страховка типа */
const toSubscriber = (row: SubscriberRow): NewsletterSubscriber => ({
	...row,
	locale: normalizeLocale(row.locale),
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const isUniqueViolation = (error: any): boolean =>
	error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

@Injectable()
export class PrismaNewsletterRepository implements INewsletterRepository {
	public constructor(private readonly prisma: PrismaService) {}

	public async findByEmail(email: string): Promise<NewsletterSubscriber | null> {
		const row = await this.prisma.newsletterSubscriber.findUnique({
			where: { email },
			select: SUBSCRIBER_SELECT,
		});
		return row ? toSubscriber(row) : null;
	}

	public async findById(id: string): Promise<NewsletterSubscriber | null> {
		const row = await this.prisma.newsletterSubscriber.findUnique({
			where: { id },
			select: SUBSCRIBER_SELECT,
		});
		return row ? toSubscriber(row) : null;
	}

	public async findByConfirmTokenHash(hash: string): Promise<NewsletterSubscriber | null> {
		const row = await this.prisma.newsletterSubscriber.findUnique({
			where: { confirmTokenHash: hash },
			select: SUBSCRIBER_SELECT,
		});
		return row ? toSubscriber(row) : null;
	}

	public async upsertPending(data: PendingSubscription): Promise<NewsletterSubscriber> {
		const pending = {
			status: 'PENDING' as const,
			locale: data.locale,
			confirmTokenHash: data.confirmTokenHash,
			confirmTokenExpiresAt: data.confirmTokenExpiresAt,
			confirmationSentAt: data.confirmationSentAt,
			consentAt: data.consentAt,
			confirmedAt: null,
			unsubscribedAt: null,
		};
		const write = (): Promise<SubscriberRow> =>
			this.prisma.newsletterSubscriber.upsert({
				where: { email: data.email },
				create: { email: data.email, userId: data.userId, ...pending },
				// userId: null не затирает уже привязанного пользователя
				update: data.userId ? { ...pending, userId: data.userId } : pending,
				select: SUBSCRIBER_SELECT,
			});
		try {
			return toSubscriber(await write());
		} catch (error) {
			// Две одновременные формы с одним адресом: второй upsert видит строку первого
			if (!isUniqueViolation(error)) throw error;
			return toSubscriber(await write());
		}
	}

	public async markConfirmed(id: string, at: Date): Promise<void> {
		await this.prisma.newsletterSubscriber.updateMany({
			where: { id, status: 'PENDING' },
			data: { status: 'CONFIRMED', confirmedAt: at },
		});
	}

	public async markUnsubscribed(id: string, at: Date): Promise<void> {
		await this.prisma.newsletterSubscriber.update({
			where: { id },
			data: {
				status: 'UNSUBSCRIBED',
				unsubscribedAt: at,
				confirmTokenHash: null,
				confirmTokenExpiresAt: null,
			},
		});
	}

	public async countByStatus(): Promise<NewsletterCounts> {
		const groups = await this.prisma.newsletterSubscriber.groupBy({
			by: ['status'],
			_count: { _all: true },
		});
		const count = (status: string): number =>
			groups.find((group) => group.status === status)?._count._all ?? 0;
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
		const rows = await this.prisma.newsletterSubscriber.findMany({
			where: { status: 'CONFIRMED', ...(afterId ? { id: { gt: afterId } } : {}) },
			orderBy: { id: 'asc' },
			take: limit,
			select: { id: true, email: true, locale: true },
		});
		return rows.map((row) => ({
			id: row.id,
			email: row.email,
			locale: normalizeLocale(row.locale) satisfies NewsletterLocale,
		}));
	}

	public async createCampaign(data: NewCampaign): Promise<NewsletterCampaign> {
		return this.prisma.newsletterCampaign.create({
			data: {
				subject: data.subject,
				body: data.body,
				recipientsTotal: data.recipientsTotal,
				createdById: data.createdById,
				createdAt: data.createdAt,
			},
			select: CAMPAIGN_SELECT,
		});
	}

	public async findCampaign(id: string): Promise<NewsletterCampaign | null> {
		return this.prisma.newsletterCampaign.findUnique({
			where: { id },
			select: CAMPAIGN_SELECT,
		});
	}

	public async listCampaigns(limit: number): Promise<NewsletterCampaign[]> {
		return this.prisma.newsletterCampaign.findMany({
			orderBy: { createdAt: 'desc' },
			take: limit,
			select: CAMPAIGN_SELECT,
		});
	}

	public async findSendingCampaignIds(): Promise<string[]> {
		const rows = await this.prisma.newsletterCampaign.findMany({
			where: { status: 'SENDING' },
			orderBy: { createdAt: 'asc' },
			select: { id: true },
		});
		return rows.map((row) => row.id);
	}

	/** Условный UPDATE — атомарная аренда без отдельной таблицы блокировок */
	public async claimCampaign(id: string, now: Date, lockedUntil: Date): Promise<boolean> {
		const { count } = await this.prisma.newsletterCampaign.updateMany({
			where: {
				id,
				status: 'SENDING',
				OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }],
			},
			data: { lockedUntil },
		});
		return count === 1;
	}

	/** Условный UPDATE: чужую аренду (после истечения нашей) не снимаем */
	public async releaseCampaign(id: string, lockedUntil: Date): Promise<void> {
		await this.prisma.newsletterCampaign.updateMany({
			where: { id, lockedUntil },
			data: { lockedUntil: null },
		});
	}

	public async renewCampaign(id: string, current: Date, next: Date): Promise<boolean> {
		const { count } = await this.prisma.newsletterCampaign.updateMany({
			where: { id, status: 'SENDING', lockedUntil: current },
			data: { lockedUntil: next },
		});
		return count === 1;
	}

	public async recordProgress(id: string, progress: CampaignProgress): Promise<void> {
		await this.prisma.newsletterCampaign.update({
			where: { id },
			data: {
				cursor: progress.cursor,
				...(progress.sent
					? { sentCount: { increment: 1 } }
					: { failedCount: { increment: 1 } }),
			},
		});
	}

	public async finishCampaign(
		id: string,
		status: Extract<NewsletterCampaignStatus, 'SENT' | 'FAILED'>,
		at: Date,
		lastError: string | null,
	): Promise<void> {
		await this.prisma.newsletterCampaign.update({
			where: { id },
			data: { status, finishedAt: at, lastError, lockedUntil: null },
		});
	}

	public async reopenCampaign(id: string): Promise<void> {
		await this.prisma.newsletterCampaign.updateMany({
			where: { id, status: 'FAILED' },
			data: { status: 'SENDING', finishedAt: null, lastError: null, lockedUntil: null },
		});
	}
}
