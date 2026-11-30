import type {
	AnalyticsRange,
	DailyTraffic,
	FunnelStep,
	NewAnalyticsEvent,
	SignupsByProvider,
	TopLesson,
	TopPage,
	TopReferrer,
} from '../entities/analytics.entity';

export interface IAnalyticsRepository {
	insertEvents(events: readonly NewAnalyticsEvent[]): Promise<void>;
	/** По дням диапазона; дни без событий репозиторий может не вернуть — домен дополнит нулями */
	dailyTraffic(range: AnalyticsRange): Promise<DailyTraffic[]>;
	/** Уникальные посетители и просмотры за весь диапазон */
	totals(range: AnalyticsRange): Promise<{ pageViews: number; visitors: number }>;
	/** Числа для воронки: уникальные посетители по событиям, регистрации и сертификаты — из своих таблиц */
	funnelCounts(range: AnalyticsRange): Promise<Record<FunnelStep, number>>;
	topPages(range: AnalyticsRange, limit: number): Promise<TopPage[]>;
	topLessons(range: AnalyticsRange, limit: number): Promise<TopLesson[]>;
	topReferrers(range: AnalyticsRange, limit: number): Promise<TopReferrer[]>;
	/**
	 * Регистрации за период (как SIGNUPS воронки: без админов) по способу входа,
	 * через который аккаунт создан, — самому раннему привязанному
	 */
	signupsByProvider(range: AnalyticsRange): Promise<SignupsByProvider[]>;
	/** Удалить события старше даты; вернуть число удалённых */
	deleteOlderThan(date: Date): Promise<number>;
}
