import type { OutgoingEmail } from '@domain/shared/email-sender.port';

import type { CampaignDraft, NewsletterLocale } from '../entities/newsletter.entity';

const BRAND = 'ngalg';

interface EmailCopy {
	readonly confirmSubject: string;
	readonly confirmTitle: string;
	readonly confirmText: string;
	readonly confirmButton: string;
	readonly confirmIgnore: string;
	readonly footer: string;
	readonly unsubscribe: string;
	readonly testBanner: string;
}

const COPY: Readonly<Record<NewsletterLocale, EmailCopy>> = {
	ru: {
		confirmSubject: 'Подтвердите подписку на рассылку ngalg',
		confirmTitle: 'Подтвердите подписку',
		confirmText:
			'Вы подписались на рассылку курса «Современный Angular»: новые уроки, статьи и разборы задач. Чтобы получать письма, подтвердите адрес — ссылка действует 48 часов.',
		confirmButton: 'Подтвердить подписку',
		confirmIgnore: 'Если вы не подписывались, просто проигнорируйте это письмо.',
		footer: 'Вы получили это письмо, потому что подписались на рассылку ngalg.',
		unsubscribe: 'Отписаться',
		testBanner: 'Тестовое письмо — подписчики его не получили.',
	},
	en: {
		confirmSubject: 'Confirm your ngalg newsletter subscription',
		confirmTitle: 'Confirm your subscription',
		confirmText:
			'You signed up for the “Modern Angular” course newsletter: new lessons, articles and problem walkthroughs. Please confirm your address — the link is valid for 48 hours.',
		confirmButton: 'Confirm subscription',
		confirmIgnore: 'If you did not sign up, just ignore this email.',
		footer: 'You received this email because you subscribed to the ngalg newsletter.',
		unsubscribe: 'Unsubscribe',
		testBanner: 'Test email — subscribers did not receive it.',
	},
	zh: {
		confirmSubject: '请确认订阅 ngalg 邮件',
		confirmTitle: '确认订阅',
		confirmText:
			'您订阅了「现代 Angular」课程邮件：新课程、文章和题目讲解。请确认您的邮箱地址——链接 48 小时内有效。',
		confirmButton: '确认订阅',
		confirmIgnore: '如果不是您本人订阅，请忽略此邮件。',
		footer: '您收到此邮件，是因为您订阅了 ngalg 邮件。',
		unsubscribe: '退订',
		testBanner: '测试邮件——订阅者没有收到。',
	},
};

export function escapeHtml(text: string): string {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

const URL_IN_TEXT = /https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)]/g;

/**
 * Текст выпуска → HTML: абзацы по пустой строке, переносы внутри абзаца — <br>,
 * адреса http(s) — ссылки. Всё остальное экранируется: HTML в тексте не исполняется.
 */
export function plainTextToHtml(text: string): string {
	return text
		.split(/\n{2,}/)
		.map((paragraph) => paragraph.trim())
		.filter(Boolean)
		.map((paragraph) => {
			const escaped = escapeHtml(paragraph).replace(URL_IN_TEXT, (url) => {
				// & уже экранирован в &amp; — для href это корректно
				return `<a href="${url}" style="color:#4f46e5">${url}</a>`;
			});
			return `<p style="margin:0 0 16px">${escaped.replace(/\n/g, '<br>')}</p>`;
		})
		.join('');
}

const layout = (lang: NewsletterLocale, content: string, footer: string): string =>
	`<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>` +
	`<body style="margin:0;padding:24px 12px;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#0f172a">` +
	`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">` +
	`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;border:1px solid #e2e8f0">` +
	`<tr><td style="padding:24px 28px 0;font-weight:700;font-size:18px;color:#4f46e5">${BRAND}</td></tr>` +
	`<tr><td style="padding:16px 28px 8px;font-size:16px;line-height:1.6">${content}</td></tr>` +
	`<tr><td style="padding:16px 28px 24px;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.5;color:#64748b">${footer}</td></tr>` +
	`</table></td></tr></table></body></html>`;

export function confirmationEmail(
	to: string,
	locale: NewsletterLocale,
	confirmUrl: string,
): OutgoingEmail {
	const copy = COPY[locale];
	const url = escapeHtml(confirmUrl);
	const content =
		`<h1 style="margin:0 0 12px;font-size:22px">${escapeHtml(copy.confirmTitle)}</h1>` +
		`<p style="margin:0 0 20px">${escapeHtml(copy.confirmText)}</p>` +
		`<p style="margin:0 0 20px"><a href="${url}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:600">${escapeHtml(copy.confirmButton)}</a></p>` +
		`<p style="margin:0 0 8px;font-size:13px;color:#64748b;word-break:break-all">${url}</p>`;
	return {
		to,
		subject: copy.confirmSubject,
		text: `${copy.confirmTitle}\n\n${copy.confirmText}\n\n${confirmUrl}\n\n${copy.confirmIgnore}`,
		html: layout(locale, content, escapeHtml(copy.confirmIgnore)),
	};
}

export interface CampaignEmailLinks {
	readonly unsubscribeUrl: string;
	/** null — тестовое письмо: заголовков отписки нет */
	readonly oneClickUrl: string | null;
}

export function campaignEmail(
	to: string,
	locale: NewsletterLocale,
	draft: CampaignDraft,
	links: CampaignEmailLinks,
	test = false,
): OutgoingEmail {
	const copy = COPY[locale];
	const unsubscribe = escapeHtml(links.unsubscribeUrl);
	const banner = test
		? `<p style="margin:0 0 16px;padding:8px 12px;border-radius:8px;background:#fef3c7;color:#92400e;font-size:13px">${escapeHtml(copy.testBanner)}</p>`
		: '';
	const footer = `${escapeHtml(copy.footer)} <a href="${unsubscribe}" style="color:#64748b">${escapeHtml(copy.unsubscribe)}</a>`;
	const subject = test ? `[TEST] ${draft.subject}` : draft.subject;
	return {
		to,
		subject,
		text: `${test ? `${copy.testBanner}\n\n` : ''}${draft.body}\n\n—\n${copy.footer}\n${copy.unsubscribe}: ${links.unsubscribeUrl}`,
		html: layout(locale, banner + plainTextToHtml(draft.body), footer),
		headers: links.oneClickUrl
			? {
					'List-Unsubscribe': `<${links.oneClickUrl}>`,
					'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
				}
			: undefined,
	};
}
