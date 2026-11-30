import type { IEmailSender } from '@domain/shared/email-sender.port';
import type { DomainLogger } from '@domain/shared/logger.port';

import {
	type AdminSupportTicketView,
	SUPPORT_CATEGORIES,
	SUPPORT_LOCALES,
	type SupportActor,
	type SupportCategory,
	type SupportLocale,
	type SupportReplyResult,
	type SupportSettings,
	type SupportStatus,
	type SupportTicketEntity,
	type SupportTicketPage,
	type SupportTicketRecord,
	type SupportTicketView,
} from '../entities/support.entity';
import {
	SupportForbiddenException,
	SupportTicketClosedException,
	SupportTicketInvalidException,
	SupportTicketNotFoundException,
	SupportTooManyOpenTicketsException,
} from '../exceptions/support.exceptions';
import type { ISupportRepository } from '../repositories/support.repository.interface';
import { newTicketEmail, replyEmail } from '../utils/support-emails';
import { SUPPORT_RULE, normalizeSupportText, ticketNumber } from '../utils/support-policy';

/** Страница админки во фронтенде (account/support-inbox) */
const ADMIN_SUPPORT_PATH = '/account/support-inbox';

const assertAdmin = (actor: SupportActor): void => {
	if (actor.role !== 'ADMIN') throw new SupportForbiddenException();
};

const errorMessage = (error: unknown): string =>
	error instanceof Error ? error.message : String(error);

export function toTicketView(ticket: SupportTicketEntity): SupportTicketView {
	return {
		id: ticket.id,
		number: ticketNumber(ticket),
		category: ticket.category,
		subject: ticket.subject,
		body: ticket.body,
		status: ticket.status,
		reply: ticket.reply,
		repliedAt: ticket.repliedAt,
		createdAt: ticket.createdAt,
	};
}

export function toAdminTicketView(record: SupportTicketRecord): AdminSupportTicketView {
	return { ...toTicketView(record.ticket), author: record.author };
}

export interface CreateSupportTicketInput {
	category: string;
	subject: string;
	body: string;
	locale?: string | null;
}

export interface ValidSupportTicket {
	category: SupportCategory;
	subject: string;
	body: string;
	locale: SupportLocale;
}

/** Тема — одна строка 3–120 символов, текст — 10–4000; язык по умолчанию — ru */
export function validateTicket(raw: CreateSupportTicketInput): ValidSupportTicket {
	const subject = normalizeSupportText(raw.subject).replace(/\s+/g, ' ');
	const body = normalizeSupportText(raw.body);
	const problems: string[] = [];
	if (!(SUPPORT_CATEGORIES as readonly string[]).includes(raw.category)) {
		problems.push('category: выберите тему обращения');
	}
	if (subject.length < SUPPORT_RULE.SUBJECT_MIN_LENGTH) {
		problems.push(`subject: не короче ${SUPPORT_RULE.SUBJECT_MIN_LENGTH} символов`);
	} else if (subject.length > SUPPORT_RULE.SUBJECT_MAX_LENGTH) {
		problems.push(`subject: не длиннее ${SUPPORT_RULE.SUBJECT_MAX_LENGTH} символов`);
	}
	if (body.length < SUPPORT_RULE.BODY_MIN_LENGTH) {
		problems.push(`body: не короче ${SUPPORT_RULE.BODY_MIN_LENGTH} символов`);
	} else if (body.length > SUPPORT_RULE.BODY_MAX_LENGTH) {
		problems.push(`body: не длиннее ${SUPPORT_RULE.BODY_MAX_LENGTH} символов`);
	}
	if (problems.length > 0) throw new SupportTicketInvalidException(problems);
	const locale = (SUPPORT_LOCALES as readonly string[]).includes(raw.locale ?? '')
		? (raw.locale as SupportLocale)
		: 'ru';
	return { category: raw.category as SupportCategory, subject, body, locale };
}

/**
 * Новое обращение из профиля. Сохраняется всегда; письмо на SUPPORT_EMAIL — по
 * возможности: упал SMTP — обращение всё равно видно в админке, ошибку пишем в лог.
 */
export class CreateSupportTicketUseCase {
	public constructor(
		private readonly repository: ISupportRepository,
		private readonly sender: IEmailSender,
		private readonly settings: SupportSettings,
		private readonly logger: DomainLogger,
	) {}

	public async execute(
		actor: SupportActor,
		raw: CreateSupportTicketInput,
	): Promise<SupportTicketView> {
		const data = validateTicket(raw);
		const open = await this.repository.countOpenByUser(actor.id);
		if (open >= SUPPORT_RULE.MAX_OPEN_PER_USER) {
			throw new SupportTooManyOpenTicketsException();
		}
		const ticket = await this.repository.create({ userId: actor.id, ...data });
		await this.notifySupport(ticket);
		return toTicketView(ticket);
	}

	private async notifySupport(ticket: SupportTicketEntity): Promise<void> {
		const to = this.settings.supportEmail;
		if (!to) {
			this.logger.warn('SUPPORT_EMAIL не задан: о новом обращении знает только админка', {
				ticketId: ticket.id,
			});
			return;
		}
		try {
			const record = await this.repository.findById(ticket.id);
			if (!record) return;
			const adminUrl = this.settings.siteUrl.replace(/\/+$/, '') + ADMIN_SUPPORT_PATH;
			await this.sender.send(newTicketEmail(to, ticket, record.author, adminUrl));
		} catch (error) {
			this.logger.warn('Письмо о новом обращении не отправлено', {
				ticketId: ticket.id,
				error: errorMessage(error),
			});
		}
	}
}

/** «Мои обращения» в профиле: последние 20, новые сверху */
export class ListMySupportTicketsUseCase {
	public constructor(private readonly repository: ISupportRepository) {}

	public async execute(actor: SupportActor): Promise<SupportTicketView[]> {
		const tickets = await this.repository.listByUser(
			actor.id,
			SUPPORT_RULE.USER_LIST_LIMIT,
		);
		return tickets.map(toTicketView);
	}
}

/** Очередь админки: фильтр по статусу (null — все) и счётчики для вкладок */
export class ListSupportTicketsUseCase {
	public constructor(private readonly repository: ISupportRepository) {}

	public async execute(
		actor: SupportActor,
		status: SupportStatus | null,
	): Promise<SupportTicketPage> {
		assertAdmin(actor);
		const [records, counts] = await Promise.all([
			this.repository.listForAdmin(status, SUPPORT_RULE.ADMIN_LIST_LIMIT),
			this.repository.countByStatus(),
		]);
		return { items: records.map(toAdminTicketView), counts };
	}
}

/**
 * Ответ админа: сохраняется в обращении (виден в профиле), статус ANSWERED, письмо
 * пользователю на его языке. Ответ можно поправить повторно — письмо уйдёт снова.
 * Письмо не ушло — ответ всё равно сохранён, emailSent: false (админка покажет).
 */
export class ReplyToSupportTicketUseCase {
	public constructor(
		private readonly repository: ISupportRepository,
		private readonly sender: IEmailSender,
		private readonly settings: SupportSettings,
		private readonly logger: DomainLogger,
		private readonly now: () => Date = () => new Date(),
	) {}

	public async execute(
		actor: SupportActor,
		id: string,
		rawReply: string,
	): Promise<SupportReplyResult> {
		assertAdmin(actor);
		const reply = normalizeSupportText(rawReply);
		if (!reply) throw new SupportTicketInvalidException(['reply: напишите ответ']);
		if (reply.length > SUPPORT_RULE.REPLY_MAX_LENGTH) {
			throw new SupportTicketInvalidException([
				`reply: не длиннее ${SUPPORT_RULE.REPLY_MAX_LENGTH} символов`,
			]);
		}
		const record = await this.repository.findById(id);
		if (!record) throw new SupportTicketNotFoundException(id);
		if (record.ticket.status === 'CLOSED') throw new SupportTicketClosedException();

		const repliedAt = this.now();
		await this.repository.saveReply(id, reply, repliedAt);
		const ticket: SupportTicketEntity = {
			...record.ticket,
			reply,
			repliedAt,
			status: 'ANSWERED',
			updatedAt: repliedAt,
		};

		// Без почты автора ответ остаётся только на сайте
		const to = record.author.email;
		let emailSent = to !== null;
		try {
			if (to !== null) {
				await this.sender.send(replyEmail(to, ticket, reply, this.settings.siteUrl));
			}
		} catch (error) {
			emailSent = false;
			this.logger.warn('Письмо с ответом поддержки не отправлено', {
				ticketId: id,
				error: errorMessage(error),
			});
		}
		return { ticket: toAdminTicketView({ ticket, author: record.author }), emailSent };
	}
}

/** Закрыть обращение (решено, спам, дубль). Повторное закрытие — не ошибка */
export class CloseSupportTicketUseCase {
	public constructor(private readonly repository: ISupportRepository) {}

	public async execute(actor: SupportActor, id: string): Promise<AdminSupportTicketView> {
		assertAdmin(actor);
		const record = await this.repository.findById(id);
		if (!record) throw new SupportTicketNotFoundException(id);
		if (record.ticket.status !== 'CLOSED') {
			await this.repository.setStatus(id, 'CLOSED');
		}
		return toAdminTicketView({ ...record, ticket: { ...record.ticket, status: 'CLOSED' } });
	}
}
