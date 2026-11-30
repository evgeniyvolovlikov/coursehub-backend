import { createHmac } from 'node:crypto';

import type { AnalyticsRange, DailyTraffic } from '../entities/analytics.entity';

export const ANALYTICS_RULE = {
	/** Событий в одном запросе: клиент копит их и шлёт пачкой */
	MAX_BATCH: 20,
	PATH_MAX_LENGTH: 200,
	HOST_MAX_LENGTH: 100,
	/** Сколько хранить сырые события */
	RETENTION_DAYS: 180,
	DEFAULT_DAYS: 30,
	MAX_DAYS: 180,
	TOP_LIMIT: 10,
	/** Длина хэша посетителя в hex: 64 бита — коллизий за день практически нет */
	VISITOR_HASH_LENGTH: 16,
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Краулеры, превью ссылок и headless-браузеры — не люди */
const BOT_UA =
	/bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|headless|lighthouse|pingdom|curl|wget|python-requests|axios|node-fetch/i;

/** YYYY-MM-DD в UTC */
export function utcDay(date: Date): string {
	return date.toISOString().slice(0, 10);
}

export function isBotUserAgent(userAgent: string | null): boolean {
	return !userAgent || BOT_UA.test(userAgent);
}

/**
 * Суточный хэш посетителя. Дата входит в сообщение: один и тот же человек завтра —
 * другой хэш, поэтому трекинга между днями нет. Без секрета хэш не перебрать.
 */
export function visitorHash(
	secret: string,
	day: string,
	ip: string | null,
	userAgent: string | null,
): string {
	return createHmac('sha256', secret)
		.update(`analytics:${day}:${ip ?? ''}:${userAgent ?? ''}`)
		.digest('hex')
		.slice(0, ANALYTICS_RULE.VISITOR_HASH_LENGTH);
}

/**
 * Путь без query, hash и мусора. Query отбрасываем: в нём бывают токены и e-mail.
 * null — не путь нашего сайта.
 */
export function normalizePath(raw: string): string | null {
	const path = raw.split(/[?#]/)[0]?.trim() ?? '';
	if (!path.startsWith('/') || path.startsWith('//')) return null;
	const trimmed = path.length > 1 ? path.replace(/\/+$/, '') : path;
	return trimmed.slice(0, ANALYTICS_RULE.PATH_MAX_LENGTH) || '/';
}

/** Хост внешнего реферера; свой сайт, мусор и пустое — null */
export function referrerHost(
	raw: string | null | undefined,
	ownHost: string | null,
): string | null {
	if (!raw) return null;
	try {
		const url = new URL(raw);
		if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
		const host = url.hostname.toLowerCase().replace(/^www\./, '');
		const own = ownHost?.toLowerCase().replace(/^www\./, '') ?? null;
		if (!host || host === own) return null;
		return host.slice(0, ANALYTICS_RULE.HOST_MAX_LENGTH);
	} catch {
		return null;
	}
}

export function normalizeLessonId(raw: string | null | undefined): string | null {
	return raw && UUID.test(raw) ? raw.toLowerCase() : null;
}

/** Последние N дней, включая сегодня (UTC): from — начало первого дня, to — сейчас */
export function analyticsRange(now: Date, requestedDays?: number): AnalyticsRange {
	const days = Math.min(
		ANALYTICS_RULE.MAX_DAYS,
		Math.max(1, Math.floor(requestedDays ?? ANALYTICS_RULE.DEFAULT_DAYS)),
	);
	const startOfToday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
	return { from: new Date(startOfToday - (days - 1) * DAY_MS), to: now, days };
}

/** Каждый день диапазона — даже без событий: график без «дыр» */
export function fillDailyGaps(
	range: AnalyticsRange,
	rows: readonly DailyTraffic[],
): DailyTraffic[] {
	const byDay = new Map(rows.map((row) => [row.date, row]));
	return Array.from({ length: range.days }, (_, index) => {
		const date = utcDay(new Date(range.from.getTime() + index * DAY_MS));
		return byDay.get(date) ?? { date, pageViews: 0, visitors: 0 };
	});
}

export function retentionCutoff(now: Date): Date {
	return new Date(now.getTime() - ANALYTICS_RULE.RETENTION_DAYS * DAY_MS);
}
