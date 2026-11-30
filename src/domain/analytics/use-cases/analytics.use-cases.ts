import {
	ANALYTICS_EVENT_NAMES,
	type AnalyticsRequestContext,
	type AnalyticsRole,
	type AnalyticsSummary,
	type ClientAnalyticsEvent,
	type FunnelStep,
	type NewAnalyticsEvent,
} from '../entities/analytics.entity';
import { AnalyticsForbiddenException } from '../exceptions/analytics.exceptions';
import type { IAnalyticsRepository } from '../repositories/analytics.repository.interface';
import {
	ANALYTICS_RULE,
	analyticsRange,
	fillDailyGaps,
	isBotUserAgent,
	normalizeLessonId,
	normalizePath,
	referrerHost,
	retentionCutoff,
	utcDay,
	visitorHash,
} from '../utils/analytics-policy';

/** Порядок шагов воронки на дашборде */
export const FUNNEL_ORDER: readonly FunnelStep[] = [
	'VISITORS',
	'LESSON_OPENERS',
	'VIDEO_STARTERS',
	'VIDEO_COMPLETERS',
	'SIGNUPS',
	'CERTIFICATES',
];

const KNOWN_EVENTS = new Set<string>(ANALYTICS_EVENT_NAMES);

/**
 * Приём пачки событий от клиента. Никогда не падает на «плохих» событиях — они просто
 * отбрасываются: аналитика не должна ломать страницу. Админы и боты не пишутся.
 * Возвращает, сколько событий принято.
 */
export class TrackEventsUseCase {
	public constructor(
		private readonly repository: IAnalyticsRepository,
		private readonly secret: string,
		private readonly now: () => Date = () => new Date(),
	) {}

	public async execute(
		events: readonly ClientAnalyticsEvent[],
		context: AnalyticsRequestContext,
	): Promise<number> {
		if (context.role === 'ADMIN' || isBotUserAgent(context.userAgent)) return 0;

		const createdAt = this.now();
		const visitor = visitorHash(
			this.secret,
			utcDay(createdAt),
			context.ip,
			context.userAgent,
		);
		const rows: NewAnalyticsEvent[] = [];
		for (const event of events.slice(0, ANALYTICS_RULE.MAX_BATCH)) {
			if (!KNOWN_EVENTS.has(event.name)) continue;
			const path = normalizePath(event.path);
			if (!path) continue;
			rows.push({
				name: event.name,
				path,
				lessonId: normalizeLessonId(event.lessonId),
				userId: context.userId,
				visitorHash: visitor,
				referrerHost:
					event.name === 'PAGE_VIEW'
						? referrerHost(event.referrer, context.ownHost)
						: null,
				createdAt,
			});
		}
		if (rows.length > 0) await this.repository.insertEvents(rows);
		return rows.length;
	}
}

/** Дашборд для админа: трафик по дням, воронка, топ страниц, уроков и рефереров */
export class GetAnalyticsSummaryUseCase {
	public constructor(
		private readonly repository: IAnalyticsRepository,
		private readonly now: () => Date = () => new Date(),
	) {}

	public async execute(role: AnalyticsRole, days?: number): Promise<AnalyticsSummary> {
		if (role !== 'ADMIN') throw new AnalyticsForbiddenException();
		const range = analyticsRange(this.now(), days);
		const limit = ANALYTICS_RULE.TOP_LIMIT;
		const [daily, totals, funnel, topPages, topLessons, referrers, signupsByProvider] =
			await Promise.all([
				this.repository.dailyTraffic(range),
				this.repository.totals(range),
				this.repository.funnelCounts(range),
				this.repository.topPages(range, limit),
				this.repository.topLessons(range, limit),
				this.repository.topReferrers(range, limit),
				this.repository.signupsByProvider(range),
			]);
		return {
			range: { from: range.from, to: range.to, days: range.days },
			totals,
			daily: fillDailyGaps(range, daily),
			funnel: FUNNEL_ORDER.map((step) => ({ step, count: funnel[step] })),
			topPages,
			topLessons,
			referrers,
			signupsByProvider,
		};
	}
}

/** Фоновая очистка: сырые события старше 180 дней не нужны */
export class PurgeOldEventsUseCase {
	public constructor(
		private readonly repository: IAnalyticsRepository,
		private readonly now: () => Date = () => new Date(),
	) {}

	public async execute(): Promise<number> {
		return this.repository.deleteOlderThan(retentionCutoff(this.now()));
	}
}
