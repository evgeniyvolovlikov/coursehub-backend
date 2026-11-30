import type { IEmailSender } from '@domain/shared/email-sender.port';
import type { DomainLogger } from '@domain/shared/logger.port';

import type {
	ConfirmResult,
	NewsletterSettings,
	SubscribeInput,
	SubscribeResult,
	UnsubscribeResult,
} from '../entities/newsletter.entity';
import {
	NewsletterDeliveryFailedException,
	NewsletterInvalidEmailException,
	NewsletterLinkInvalidException,
} from '../exceptions/newsletter.exceptions';
import type { INewsletterRepository } from '../repositories/newsletter.repository.interface';
import { confirmationEmail } from '../utils/newsletter-emails';
import {
	NEWSLETTER_RULE,
	generateConfirmToken,
	hashConfirmToken,
	isConfirmTokenShape,
	isResendTooSoon,
	isValidUnsubscribeToken,
	newsletterLinks,
	normalizeEmail,
	normalizeLocale,
} from '../utils/newsletter-policy';

const CONFIRMATION_SENT: SubscribeResult = { status: 'CONFIRMATION_SENT' };

/**
 * Подписка с двойным подтверждением. Ответ всегда один и тот же — «письмо отправлено»:
 * по форме нельзя узнать, подписан ли чужой адрес. Уже подтверждённому письмо не шлём,
 * ожидающему — не чаще раза в 2 минуты (иначе форму можно превратить в спам-пушку).
 */
export class SubscribeUseCase {
	public constructor(
		private readonly repository: INewsletterRepository,
		private readonly sender: IEmailSender,
		private readonly settings: NewsletterSettings,
		private readonly logger: DomainLogger,
		private readonly now: () => Date = () => new Date(),
		private readonly newToken: () => string = () => generateConfirmToken(),
	) {}

	public async execute(input: SubscribeInput): Promise<SubscribeResult> {
		const email = normalizeEmail(input.email);
		if (!email) throw new NewsletterInvalidEmailException();

		const now = this.now();
		const existing = await this.repository.findByEmail(email);
		if (existing?.status === 'CONFIRMED') return CONFIRMATION_SENT;
		if (
			existing?.status === 'PENDING' &&
			isResendTooSoon(existing.confirmationSentAt, now)
		) {
			return CONFIRMATION_SENT;
		}

		const token = this.newToken();
		const locale = normalizeLocale(input.locale);
		await this.repository.upsertPending({
			email,
			locale,
			userId: input.userId,
			confirmTokenHash: hashConfirmToken(token),
			confirmTokenExpiresAt: new Date(now.getTime() + NEWSLETTER_RULE.CONFIRM_TTL_MS),
			confirmationSentAt: now,
			consentAt: now,
		});

		try {
			await this.sender.send(
				confirmationEmail(
					email,
					locale,
					newsletterLinks.confirm(this.settings.siteUrl, token),
				),
			);
		} catch (error) {
			this.logger.warn('Письмо подтверждения подписки не отправлено', {
				error: error instanceof Error ? error.message : String(error),
			});
			throw new NewsletterDeliveryFailedException();
		}
		return CONFIRMATION_SENT;
	}
}

/**
 * Подтверждение по ссылке из письма. Повторный переход по той же ссылке — не ошибка:
 * токен остаётся до отписки или новой подписки, срок проверяется только у PENDING.
 */
export class ConfirmSubscriptionUseCase {
	public constructor(
		private readonly repository: INewsletterRepository,
		private readonly now: () => Date = () => new Date(),
	) {}

	public async execute(token: string): Promise<ConfirmResult> {
		if (!isConfirmTokenShape(token)) throw new NewsletterLinkInvalidException();
		const subscriber = await this.repository.findByConfirmTokenHash(
			hashConfirmToken(token),
		);
		if (!subscriber || subscriber.status === 'UNSUBSCRIBED') {
			throw new NewsletterLinkInvalidException();
		}
		if (subscriber.status === 'CONFIRMED') return { status: 'CONFIRMED' };

		const now = this.now();
		const expiresAt = subscriber.confirmTokenExpiresAt;
		if (!expiresAt || expiresAt.getTime() <= now.getTime()) {
			throw new NewsletterLinkInvalidException();
		}
		await this.repository.markConfirmed(subscriber.id, now);
		return { status: 'CONFIRMED' };
	}
}

/**
 * Отписка по ссылке из письма (страница сайта) или в один клик из почтового клиента
 * (RFC 8058). Идемпотентна: повторная отписка — тот же успешный ответ.
 */
export class UnsubscribeUseCase {
	public constructor(
		private readonly repository: INewsletterRepository,
		private readonly settings: NewsletterSettings,
		private readonly now: () => Date = () => new Date(),
	) {}

	public async execute(subscriberId: string, token: string): Promise<UnsubscribeResult> {
		if (!isValidUnsubscribeToken(this.settings.secret, subscriberId, token)) {
			throw new NewsletterLinkInvalidException();
		}
		const subscriber = await this.repository.findById(subscriberId);
		if (!subscriber) throw new NewsletterLinkInvalidException();
		if (subscriber.status !== 'UNSUBSCRIBED') {
			await this.repository.markUnsubscribed(subscriber.id, this.now());
		}
		return { status: 'UNSUBSCRIBED' };
	}
}
