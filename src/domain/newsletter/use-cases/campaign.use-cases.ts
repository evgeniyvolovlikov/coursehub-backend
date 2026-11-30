import type { IEmailSender } from '@domain/shared/email-sender.port';

import type {
	CampaignDraft,
	CampaignStepResult,
	NewsletterActor,
	NewsletterCampaign,
	NewsletterCampaignView,
	NewsletterSettings,
	NewsletterSummary,
} from '../entities/newsletter.entity';
import {
	NewsletterCampaignNotFoundException,
	NewsletterCampaignNotResumableException,
	NewsletterDeliveryFailedException,
	NewsletterDeliveryNotConfiguredException,
	NewsletterDraftInvalidException,
	NewsletterForbiddenException,
	NewsletterNoRecipientsException,
	NewsletterTestRecipientMissingException,
} from '../exceptions/newsletter.exceptions';
import type { INewsletterRepository } from '../repositories/newsletter.repository.interface';
import { campaignEmail } from '../utils/newsletter-emails';
import {
	NEWSLETTER_RULE,
	newsletterLinks,
	normalizeCampaignText,
	shortError,
	toCampaignView,
	unsubscribeToken,
} from '../utils/newsletter-policy';

const assertAdmin = (actor: NewsletterActor): void => {
	if (actor.role !== 'ADMIN') throw new NewsletterForbiddenException();
};

/** Тема — одна строка до 150 символов, текст — до 20 000 */
export function validateDraft(raw: CampaignDraft): CampaignDraft {
	const subject = normalizeCampaignText(raw.subject);
	const body = normalizeCampaignText(raw.body);
	const problems: string[] = [];
	if (!subject) problems.push('subject: укажите тему письма');
	else if (subject.includes('\n')) problems.push('subject: тема — в одну строку');
	else if (subject.length > NEWSLETTER_RULE.SUBJECT_MAX_LENGTH) {
		problems.push(`subject: не длиннее ${NEWSLETTER_RULE.SUBJECT_MAX_LENGTH} символов`);
	}
	if (!body) problems.push('body: напишите текст письма');
	else if (body.length > NEWSLETTER_RULE.BODY_MAX_LENGTH) {
		problems.push(`body: не длиннее ${NEWSLETTER_RULE.BODY_MAX_LENGTH} символов`);
	}
	if (problems.length > 0) throw new NewsletterDraftInvalidException(problems);
	return { subject, body };
}

/** Сводка для админки: подписчики по статусам и последние выпуски */
export class GetNewsletterSummaryUseCase {
	public constructor(
		private readonly repository: INewsletterRepository,
		private readonly settings: NewsletterSettings,
	) {}

	public async execute(actor: NewsletterActor): Promise<NewsletterSummary> {
		assertAdmin(actor);
		const [subscribers, campaigns] = await Promise.all([
			this.repository.countByStatus(),
			this.repository.listCampaigns(NEWSLETTER_RULE.CAMPAIGNS_IN_SUMMARY),
		]);
		return {
			subscribers,
			campaigns: campaigns.map(toCampaignView),
			deliveryConfigured: this.settings.deliveryConfigured,
		};
	}
}

/** Тестовое письмо владельцу (SUPPORT_EMAIL): проверить вёрстку и ссылки до отправки всем */
export class SendTestCampaignUseCase {
	public constructor(
		private readonly sender: IEmailSender,
		private readonly settings: NewsletterSettings,
	) {}

	public async execute(actor: NewsletterActor, raw: CampaignDraft): Promise<void> {
		assertAdmin(actor);
		const draft = validateDraft(raw);
		const to = this.settings.testRecipient;
		if (to === null) throw new NewsletterTestRecipientMissingException();
		const site = this.settings.siteUrl.replace(/\/+$/, '');
		try {
			await this.sender.send(
				campaignEmail(
					to,
					'ru',
					draft,
					{ unsubscribeUrl: `${site}/newsletter/unsubscribe`, oneClickUrl: null },
					true,
				),
			);
		} catch {
			throw new NewsletterDeliveryFailedException();
		}
	}
}

/**
 * Запуск выпуска: запись SENDING с числом получателей на момент запуска. Сами письма
 * отправляет фоновый исполнитель (NewsletterCampaignRunner) по шагам ProcessCampaignStep.
 */
export class StartCampaignUseCase {
	public constructor(
		private readonly repository: INewsletterRepository,
		private readonly settings: NewsletterSettings,
		private readonly now: () => Date = () => new Date(),
	) {}

	public async execute(
		actor: NewsletterActor,
		raw: CampaignDraft,
	): Promise<NewsletterCampaignView> {
		assertAdmin(actor);
		const draft = validateDraft(raw);
		// Без SMTP выпуск сразу упал бы на первых письмах — говорим об этом до запуска
		if (!this.settings.deliveryConfigured)
			throw new NewsletterDeliveryNotConfiguredException();
		const { confirmed } = await this.repository.countByStatus();
		if (confirmed === 0) throw new NewsletterNoRecipientsException();
		const campaign = await this.repository.createCampaign({
			...draft,
			recipientsTotal: confirmed,
			createdById: actor.id,
			createdAt: this.now(),
		});
		return toCampaignView(campaign);
	}
}

/** Выпуск, остановленный из-за ошибок провайдера, продолжается с того же получателя */
export class ResumeCampaignUseCase {
	public constructor(private readonly repository: INewsletterRepository) {}

	public async execute(actor: NewsletterActor, id: string): Promise<NewsletterCampaignView> {
		assertAdmin(actor);
		const campaign = await this.repository.findCampaign(id);
		if (!campaign) throw new NewsletterCampaignNotFoundException(id);
		if (campaign.status !== 'FAILED') throw new NewsletterCampaignNotResumableException();
		await this.repository.reopenCampaign(id);
		return toCampaignView({
			...campaign,
			status: 'SENDING',
			lastError: null,
			finishedAt: null,
		});
	}
}

/**
 * Один шаг фоновой отправки: взять аренду, отправить до BATCH_SIZE писем по порядку id,
 * после КАЖДОГО письма сдвинуть курсор (перезапуск сервера повторит максимум одно письмо).
 * Подписчик, отписавшийся во время выпуска, в выборку уже не попадёт.
 * 5 ошибок подряд — провайдер недоступен: выпуск FAILED, админ может продолжить позже.
 */
export class ProcessCampaignStepUseCase {
	public constructor(
		private readonly repository: INewsletterRepository,
		private readonly sender: IEmailSender,
		private readonly settings: NewsletterSettings,
		private readonly intervalMs: number,
		private readonly now: () => Date = () => new Date(),
		private readonly sleep: (ms: number) => Promise<void> = (ms) =>
			new Promise((resolve) => setTimeout(resolve, ms)),
	) {}

	public async execute(campaignId: string): Promise<CampaignStepResult> {
		const now = this.now();
		const lease = { until: new Date(now.getTime() + NEWSLETTER_RULE.LEASE_MS) };
		const claimed = await this.repository.claimCampaign(campaignId, now, lease.until);
		if (!claimed) return 'BUSY';

		const campaign = await this.repository.findCampaign(campaignId);
		if (!campaign || campaign.status !== 'SENDING') return 'NOT_ACTIVE';
		try {
			return await this.sendBatch(campaign, lease);
		} finally {
			// Снимаем только СВОЮ аренду: если она истекла и выпуск взял другой инстанс,
			// его аренду не трогаем. После SENT/FAILED аренда уже снята — повтор безвреден
			await this.repository.releaseCampaign(campaignId, lease.until);
		}
	}

	/**
	 * Продлить аренду, если прошла половина срока: батч из 50 писем при медленном SMTP
	 * может идти дольше LEASE_MS. false — аренду забрал другой инстанс, останавливаемся.
	 */
	private async keepLease(campaignId: string, lease: { until: Date }): Promise<boolean> {
		const now = this.now();
		if (lease.until.getTime() - now.getTime() > NEWSLETTER_RULE.LEASE_MS / 2) return true;
		const next = new Date(now.getTime() + NEWSLETTER_RULE.LEASE_MS);
		const renewed = await this.repository.renewCampaign(campaignId, lease.until, next);
		if (renewed) lease.until = next;
		return renewed;
	}

	private async sendBatch(
		campaign: NewsletterCampaign,
		lease: { until: Date },
	): Promise<CampaignStepResult> {
		const campaignId = campaign.id;

		const recipients = await this.repository.confirmedAfter(
			campaign.cursor,
			NEWSLETTER_RULE.BATCH_SIZE,
		);
		if (recipients.length === 0) {
			await this.repository.finishCampaign(campaignId, 'SENT', this.now(), null);
			return 'FINISHED';
		}

		/*
		 * Неудачи подряд не записываются сразу: если их наберётся MAX подряд — это сбой
		 * провайдера, а не плохие адреса, и после «Продолжить» эти получатели должны
		 * получить письмо (курсор остаётся перед ними). Одиночная неудача, за которой
		 * идёт успех, записывается как failed — повторно такой адрес не пробуем.
		 */
		const failedInRow: string[] = [];
		const flushFailures = async (): Promise<void> => {
			for (const id of failedInRow) {
				await this.repository.recordProgress(campaignId, { cursor: id, sent: false });
			}
			failedInRow.length = 0;
		};

		for (const [index, recipient] of recipients.entries()) {
			if (index > 0 && this.intervalMs > 0) await this.sleep(this.intervalMs);
			if (!(await this.keepLease(campaignId, lease))) {
				await flushFailures();
				return 'BUSY';
			}
			const token = unsubscribeToken(this.settings.secret, recipient.id);
			try {
				await this.sender.send(
					campaignEmail(recipient.email, recipient.locale, campaign, {
						unsubscribeUrl: newsletterLinks.unsubscribe(
							this.settings.siteUrl,
							recipient.id,
							token,
						),
						oneClickUrl: newsletterLinks.oneClick(
							this.settings.siteUrl,
							recipient.id,
							token,
						),
					}),
				);
			} catch (error) {
				failedInRow.push(recipient.id);
				if (failedInRow.length >= NEWSLETTER_RULE.MAX_CONSECUTIVE_FAILURES) {
					await this.repository.finishCampaign(
						campaignId,
						'FAILED',
						this.now(),
						shortError(error),
					);
					return 'FAILED';
				}
				continue;
			}
			await flushFailures();
			await this.repository.recordProgress(campaignId, {
				cursor: recipient.id,
				sent: true,
			});
		}
		await flushFailures();
		return 'SENT_BATCH';
	}
}

/** id выпусков в статусе SENDING: фоновый исполнитель подхватывает их после перезапуска */
export class ListSendingCampaignsUseCase {
	public constructor(private readonly repository: INewsletterRepository) {}

	public async execute(): Promise<string[]> {
		return this.repository.findSendingCampaignIds();
	}
}
