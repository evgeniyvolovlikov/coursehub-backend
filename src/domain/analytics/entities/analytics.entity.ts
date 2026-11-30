/**
 * Своя аналитика (этап 14): события пишутся в нашу БД, без сторонних скриптов и cookie.
 * Посетитель — суточный хэш (HMAC от секрета, даты, IP и User-Agent): уникальных за день
 * посчитать можно, связать дни или восстановить IP без секрета — нельзя. Сами IP и UA
 * не хранятся. Админы и боты в статистику не попадают.
 */

export type AnalyticsRole = 'USER' | 'ADMIN';

export const ANALYTICS_EVENT_NAMES = [
	'PAGE_VIEW',
	'LESSON_OPEN',
	'VIDEO_START',
	'VIDEO_COMPLETE',
	'CERTIFICATE_DOWNLOAD',
	'SHARE',
] as const;

export type AnalyticsEventName = (typeof ANALYTICS_EVENT_NAMES)[number];

/** Событие, как его прислал клиент (до нормализации) */
export interface ClientAnalyticsEvent {
	name: AnalyticsEventName;
	/** Путь страницы без query и hash: /courses/modern-angular */
	path: string;
	/** Для событий урока */
	lessonId?: string | null;
	/** document.referrer — сохраняется только хост внешнего сайта */
	referrer?: string | null;
}

/** Кто и откуда прислал события: заполняет app-слой из запроса */
export interface AnalyticsRequestContext {
	userId: string | null;
	role: AnalyticsRole | null;
	ip: string | null;
	userAgent: string | null;
	/** Хост нашего сайта: переходы внутри сайта — не реферер */
	ownHost: string | null;
}

/** Строка analytics_events */
export interface NewAnalyticsEvent {
	name: AnalyticsEventName;
	path: string;
	lessonId: string | null;
	userId: string | null;
	visitorHash: string;
	referrerHost: string | null;
	createdAt: Date;
}

export interface AnalyticsRange {
	from: Date;
	to: Date;
	days: number;
}

export interface DailyTraffic {
	/** YYYY-MM-DD (UTC) */
	date: string;
	pageViews: number;
	visitors: number;
}

export type FunnelStep =
	| 'VISITORS'
	| 'LESSON_OPENERS'
	| 'VIDEO_STARTERS'
	| 'VIDEO_COMPLETERS'
	| 'SIGNUPS'
	| 'CERTIFICATES';

export interface FunnelEntry {
	step: FunnelStep;
	count: number;
}

export interface TopPage {
	path: string;
	views: number;
}

export interface TopLesson {
	lessonId: string;
	title: string;
	sequenceOrder: number;
	opens: number;
}

export interface TopReferrer {
	host: string;
	visitors: number;
}

/** Способ входа, через который пользователь зарегистрировался (первый привязанный) */
export type SignupProvider = 'GITHUB' | 'GOOGLE' | 'YANDEX';

export interface SignupsByProvider {
	provider: SignupProvider;
	count: number;
}

export interface AnalyticsSummary {
	range: { from: Date; to: Date; days: number };
	totals: { pageViews: number; visitors: number };
	daily: DailyTraffic[];
	funnel: FunnelEntry[];
	topPages: TopPage[];
	topLessons: TopLesson[];
	referrers: TopReferrer[];
	/** Регистрации за период по способу входа, без админов; больше — выше */
	signupsByProvider: SignupsByProvider[];
}
