import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

import {
	NEWSLETTER_LOCALES,
	type NewsletterCampaign,
	type NewsletterCampaignView,
	type NewsletterLocale,
} from '../entities/newsletter.entity';

export const NEWSLETTER_RULE = {
	/** RFC 5321: адрес целиком не длиннее 254 символов */
	EMAIL_MAX_LENGTH: 254,
	/** Ссылка подтверждения живёт двое суток */
	CONFIRM_TTL_MS: 48 * 60 * 60 * 1000,
	/** Повторное письмо подтверждения на тот же адрес — не чаще раза в 2 минуты */
	RESEND_COOLDOWN_MS: 2 * 60 * 1000,
	SUBJECT_MAX_LENGTH: 150,
	BODY_MAX_LENGTH: 20_000,
	/** Сколько получателей выпуска обрабатывается за один шаг (и аренду) */
	BATCH_SIZE: 50,
	/** Аренда выпуска одним инстансом; продлевается каждым шагом */
	LEASE_MS: 2 * 60 * 1000,
	/** Столько ошибок подряд — провайдер лежит: выпуск останавливается (FAILED) */
	MAX_CONSECUTIVE_FAILURES: 5,
	CAMPAIGNS_IN_SUMMARY: 20,
	LAST_ERROR_MAX_LENGTH: 300,
} as const;

/**
 * Простая проверка формы адреса: локальная часть, «@», домен с точкой, без пробелов.
 * Полный RFC 5322 не нужен — настоящую проверку делает письмо с подтверждением.
 */
const EMAIL_SHAPE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;

/** trim + lower case; null — адрес некорректен */
export function normalizeEmail(raw: string): string | null {
	const email = raw.trim().toLowerCase();
	if (email.length < 3 || email.length > NEWSLETTER_RULE.EMAIL_MAX_LENGTH) return null;
	return EMAIL_SHAPE.test(email) ? email : null;
}

/** Неизвестный язык (или «en-US») сводится к поддерживаемому; по умолчанию — ru */
export function normalizeLocale(raw: string | null | undefined): NewsletterLocale {
	const base = (raw ?? '').trim().toLowerCase().slice(0, 2);
	return (NEWSLETTER_LOCALES as readonly string[]).includes(base)
		? (base as NewsletterLocale)
		: 'ru';
}

/** Токен подтверждения: 32 случайных байта в base64url (43 символа) */
export function generateConfirmToken(random: (size: number) => Buffer = randomBytes): string {
	return random(32).toString('base64url');
}

/** В БД — только sha256 токена: утечка базы не даёт подтвердить чужую подписку */
export function hashConfirmToken(token: string): string {
	return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** Форма токена из письма: защищает БД от мусорных запросов */
export function isConfirmTokenShape(token: string): boolean {
	return /^[A-Za-z0-9_-]{43}$/.test(token);
}

/**
 * Подпись ссылки отписки: HMAC(id). Хранить ничего не нужно, ссылка в каждом письме
 * одна и та же, а подобрать её для чужого id нельзя без секрета.
 */
export function unsubscribeToken(secret: string, subscriberId: string): string {
	return createHmac('sha256', secret)
		.update(`newsletter-unsubscribe:${subscriberId}`)
		.digest('base64url')
		.slice(0, 32);
}

export function isValidUnsubscribeToken(
	secret: string,
	subscriberId: string,
	token: string,
): boolean {
	const expected = Buffer.from(unsubscribeToken(secret, subscriberId));
	const actual = Buffer.from(token);
	return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Повторное письмо подтверждения ещё рано (защита от «бомбардировки» чужого ящика) */
export function isResendTooSoon(sentAt: Date | null, now: Date): boolean {
	return (
		sentAt !== null && now.getTime() - sentAt.getTime() < NEWSLETTER_RULE.RESEND_COOLDOWN_MS
	);
}

const siteBase = (siteUrl: string): string => siteUrl.replace(/\/+$/, '');

export const newsletterLinks = {
	/** Страница фронтенда: она сама отправит POST — сканеры ссылок в почте не подтвердят */
	confirm: (siteUrl: string, token: string): string =>
		`${siteBase(siteUrl)}/newsletter/confirm?token=${encodeURIComponent(token)}`,
	unsubscribe: (siteUrl: string, id: string, token: string): string =>
		`${siteBase(siteUrl)}/newsletter/unsubscribe?id=${encodeURIComponent(id)}&token=${encodeURIComponent(token)}`,
	/** RFC 8058: почтовый клиент сам шлёт POST сюда по кнопке «Отписаться» */
	oneClick: (siteUrl: string, id: string, token: string): string =>
		`${siteBase(siteUrl)}/api/newsletter/unsubscribe/one-click?id=${encodeURIComponent(id)}&token=${encodeURIComponent(token)}`,
} as const;

/** Тема и текст выпуска: обрезка пробелов, переводы строк — в \n */
export function normalizeCampaignText(raw: string): string {
	return raw.replace(/\r\n?/g, '\n').trim();
}

export function shortError(error: unknown): string {
	const message = error instanceof Error ? error.message : String(error);
	return message.slice(0, NEWSLETTER_RULE.LAST_ERROR_MAX_LENGTH);
}

export function toCampaignView(campaign: NewsletterCampaign): NewsletterCampaignView {
	return {
		id: campaign.id,
		subject: campaign.subject,
		status: campaign.status,
		recipientsTotal: campaign.recipientsTotal,
		sentCount: campaign.sentCount,
		failedCount: campaign.failedCount,
		lastError: campaign.lastError,
		createdAt: campaign.createdAt.toISOString(),
		finishedAt: campaign.finishedAt?.toISOString() ?? null,
	};
}
