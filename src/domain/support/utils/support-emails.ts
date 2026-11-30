import type { OutgoingEmail } from '@domain/shared/email-sender.port';

import type {
	SupportAuthor,
	SupportCategory,
	SupportLocale,
	SupportTicketEntity,
} from '../entities/support.entity';
import { ticketNumber } from './support-policy';

const BRAND = 'ngalg';
const PROFILE_SUPPORT_PATH = '/account/support';

/** Категории — в письме админу (всегда по-русски) */
const CATEGORY_RU: Readonly<Record<SupportCategory, string>> = {
	QUESTION: 'Вопрос по курсу',
	BUG: 'Ошибка на сайте',
	ACCOUNT: 'Аккаунт и вход',
	OTHER: 'Другое',
};

interface ReplyCopy {
	readonly subject: (number: string, subject: string) => string;
	readonly greeting: string;
	readonly yourMessage: string;
	readonly link: string;
	readonly footer: string;
}

const REPLY_COPY: Readonly<Record<SupportLocale, ReplyCopy>> = {
	ru: {
		subject: (number, subject) => `Ответ поддержки ngalg [#${number}]: ${subject}`,
		greeting: 'Здравствуйте! Ответ на ваше обращение:',
		yourMessage: 'Ваше обращение',
		link: 'Все обращения — в профиле',
		footer: 'Нужно уточнить — напишите новое обращение из профиля.',
	},
	en: {
		subject: (number, subject) => `ngalg support reply [#${number}]: ${subject}`,
		greeting: 'Hello! Here is the reply to your request:',
		yourMessage: 'Your request',
		link: 'All your requests are in your profile',
		footer: 'Need more help? Send a new request from your profile.',
	},
	zh: {
		subject: (number, subject) => `ngalg 客服回复 [#${number}]：${subject}`,
		greeting: '您好！这是对您请求的回复：',
		yourMessage: '您的请求',
		link: '所有请求都在个人资料中',
		footer: '如需进一步帮助，请在个人资料中提交新的请求。',
	},
};

function escapeHtml(text: string): string {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

/** Текст пользователя → HTML: экранирование и переносы строк; HTML в тексте не исполняется */
function textToHtml(text: string): string {
	return escapeHtml(text).replace(/\n/g, '<br>');
}

function layout(content: string): string {
	return (
		'<!doctype html><html><body style="margin:0;padding:24px;background:#f5f7fb;' +
		'font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#1b1f2a">' +
		'<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;padding:24px">' +
		`<div style="font-weight:700;font-size:18px;margin-bottom:16px">${BRAND}</div>` +
		content +
		'</div></body></html>'
	);
}

const quote = (html: string): string =>
	`<div style="margin:0 0 16px;padding:12px 16px;border-left:3px solid #c7c4fb;` +
	`background:#f5f7fb;border-radius:0 8px 8px 0">${html}</div>`;

/**
 * Новое обращение — письмо на SUPPORT_EMAIL. Reply-To — адрес пользователя: если удобнее,
 * можно ответить прямо из почты (но тогда ответ не попадёт в профиль — лучше из админки).
 */
export function newTicketEmail(
	to: string,
	ticket: SupportTicketEntity,
	author: SupportAuthor,
	adminUrl: string,
): OutgoingEmail {
	const number = ticketNumber(ticket);
	const name = author.username ?? 'пользователь без имени';
	const who = author.email ? `${name} <${author.email}>` : name;
	const category = CATEGORY_RU[ticket.category];
	const text = [
		`Новое обращение #${number}`,
		`От: ${who}`,
		`Категория: ${category}`,
		`Тема: ${ticket.subject}`,
		'',
		ticket.body,
		'',
		`Ответить в админке: ${adminUrl}`,
	].join('\n');
	const html = layout(
		`<p style="margin:0 0 8px"><b>Новое обращение #${number}</b></p>` +
			`<p style="margin:0 0 4px;color:#4a5163">От: ${escapeHtml(who)}</p>` +
			`<p style="margin:0 0 4px;color:#4a5163">Категория: ${escapeHtml(category)}</p>` +
			`<p style="margin:0 0 16px;color:#4a5163">Тема: ${escapeHtml(ticket.subject)}</p>` +
			quote(textToHtml(ticket.body)) +
			`<a href="${escapeHtml(adminUrl)}" style="color:#4f46e5">Ответить в админке</a>`,
	);
	return {
		to,
		subject: `[${BRAND} поддержка #${number}] ${ticket.subject}`,
		text,
		html,
		...(author.email ? { headers: { 'Reply-To': author.email } } : {}),
	};
}

/** Ответ админа — пользователю, на языке, на котором он писал */
export function replyEmail(
	to: string,
	ticket: SupportTicketEntity,
	reply: string,
	siteUrl: string,
): OutgoingEmail {
	const copy = REPLY_COPY[ticket.locale];
	const number = ticketNumber(ticket);
	const link = siteUrl.replace(/\/+$/, '') + PROFILE_SUPPORT_PATH;
	const text = [
		copy.greeting,
		'',
		reply,
		'',
		`— ${copy.yourMessage} #${number}: ${ticket.subject}`,
		ticket.body,
		'',
		`${copy.link}: ${link}`,
		copy.footer,
	].join('\n');
	const html = layout(
		`<p style="margin:0 0 16px">${escapeHtml(copy.greeting)}</p>` +
			`<div style="margin:0 0 24px;line-height:1.55">${textToHtml(reply)}</div>` +
			`<p style="margin:0 0 8px;color:#7a8194;font-size:13px">${escapeHtml(copy.yourMessage)} #${number}: ` +
			`${escapeHtml(ticket.subject)}</p>` +
			quote(
				`<span style="color:#4a5163;font-size:13px">${textToHtml(ticket.body)}</span>`,
			) +
			`<p style="margin:0 0 8px"><a href="${escapeHtml(link)}" style="color:#4f46e5">${escapeHtml(copy.link)}</a></p>` +
			`<p style="margin:0;color:#7a8194;font-size:13px">${escapeHtml(copy.footer)}</p>`,
	);
	return { to, subject: copy.subject(number, ticket.subject), text, html };
}
