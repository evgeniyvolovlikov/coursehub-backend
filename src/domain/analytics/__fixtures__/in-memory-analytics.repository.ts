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
import type { IAnalyticsRepository } from '../repositories/analytics.repository.interface';
import { utcDay } from '../utils/analytics-policy';

/** События в памяти; агрегаты — те же определения, что в SQL Prisma-репозитория */
export class InMemoryAnalyticsRepository implements IAnalyticsRepository {
	public readonly events: NewAnalyticsEvent[] = [];
	public signups = 0;
	public certificates = 0;
	/** Готовый ответ «регистрации по способу входа»: тестам use-case важна передача, не SQL */
	public signupProviders: SignupsByProvider[] = [];
	public readonly lessonTitles = new Map<string, { title: string; sequenceOrder: number }>();

	public async insertEvents(events: readonly NewAnalyticsEvent[]): Promise<void> {
		this.events.push(...events);
	}

	public async dailyTraffic(range: AnalyticsRange): Promise<DailyTraffic[]> {
		const days = new Map<string, { views: number; visitors: Set<string> }>();
		for (const event of this.inRange(range)) {
			if (event.name !== 'PAGE_VIEW') continue;
			const day = utcDay(event.createdAt);
			const entry = days.get(day) ?? { views: 0, visitors: new Set<string>() };
			entry.views++;
			entry.visitors.add(event.visitorHash);
			days.set(day, entry);
		}
		return [...days].map(([date, entry]) => ({
			date,
			pageViews: entry.views,
			visitors: entry.visitors.size,
		}));
	}

	public async totals(
		range: AnalyticsRange,
	): Promise<{ pageViews: number; visitors: number }> {
		const views = this.inRange(range).filter((event) => event.name === 'PAGE_VIEW');
		return {
			pageViews: views.length,
			visitors: new Set(views.map((event) => event.visitorHash)).size,
		};
	}

	public async funnelCounts(range: AnalyticsRange): Promise<Record<FunnelStep, number>> {
		const unique = (name?: NewAnalyticsEvent['name']): number =>
			new Set(
				this.inRange(range)
					.filter((event) => name === undefined || event.name === name)
					.map((event) => event.visitorHash),
			).size;
		return {
			VISITORS: unique(),
			LESSON_OPENERS: unique('LESSON_OPEN'),
			VIDEO_STARTERS: unique('VIDEO_START'),
			VIDEO_COMPLETERS: unique('VIDEO_COMPLETE'),
			SIGNUPS: this.signups,
			CERTIFICATES: this.certificates,
		};
	}

	public async topPages(range: AnalyticsRange, limit: number): Promise<TopPage[]> {
		const counts = new Map<string, number>();
		for (const event of this.inRange(range)) {
			if (event.name === 'PAGE_VIEW')
				counts.set(event.path, (counts.get(event.path) ?? 0) + 1);
		}
		return [...counts]
			.map(([path, views]) => ({ path, views }))
			.sort((a, b) => b.views - a.views || a.path.localeCompare(b.path))
			.slice(0, limit);
	}

	public async topLessons(range: AnalyticsRange, limit: number): Promise<TopLesson[]> {
		const counts = new Map<string, number>();
		for (const event of this.inRange(range)) {
			if (event.name === 'LESSON_OPEN' && event.lessonId) {
				counts.set(event.lessonId, (counts.get(event.lessonId) ?? 0) + 1);
			}
		}
		const rows: TopLesson[] = [];
		for (const [lessonId, opens] of counts) {
			const lesson = this.lessonTitles.get(lessonId);
			if (lesson) rows.push({ lessonId, opens, ...lesson });
		}
		return rows.sort((a, b) => b.opens - a.opens).slice(0, limit);
	}

	public async signupsByProvider(): Promise<SignupsByProvider[]> {
		return [...this.signupProviders].sort((a, b) => b.count - a.count);
	}

	public async topReferrers(range: AnalyticsRange, limit: number): Promise<TopReferrer[]> {
		const hosts = new Map<string, Set<string>>();
		for (const event of this.inRange(range)) {
			if (!event.referrerHost) continue;
			const set = hosts.get(event.referrerHost) ?? new Set<string>();
			set.add(event.visitorHash);
			hosts.set(event.referrerHost, set);
		}
		return [...hosts]
			.map(([host, set]) => ({ host, visitors: set.size }))
			.sort((a, b) => b.visitors - a.visitors)
			.slice(0, limit);
	}

	public async deleteOlderThan(date: Date): Promise<number> {
		const before = this.events.length;
		const kept = this.events.filter((event) => event.createdAt >= date);
		this.events.splice(0, this.events.length, ...kept);
		return before - kept.length;
	}

	private inRange(range: AnalyticsRange): NewAnalyticsEvent[] {
		return this.events.filter(
			(event) => event.createdAt >= range.from && event.createdAt <= range.to,
		);
	}
}
