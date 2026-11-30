import { InMemoryAnalyticsRepository } from '../__fixtures__/in-memory-analytics.repository';
import type {
	AnalyticsRequestContext,
	ClientAnalyticsEvent,
} from '../entities/analytics.entity';
import { AnalyticsForbiddenException } from '../exceptions/analytics.exceptions';
import {
	ANALYTICS_RULE,
	analyticsRange,
	isBotUserAgent,
	normalizeLessonId,
	normalizePath,
	referrerHost,
	retentionCutoff,
	visitorHash,
} from '../utils/analytics-policy';
import {
	FUNNEL_ORDER,
	GetAnalyticsSummaryUseCase,
	PurgeOldEventsUseCase,
	TrackEventsUseCase,
} from './analytics.use-cases';

const NOW = new Date('2026-11-02T12:00:00.000Z');
const SECRET = 'analytics-secret';
const LESSON = '0f8fad5b-d9cb-469f-a165-70867728950e';
const BROWSER = 'Mozilla/5.0 (Macintosh) Chrome/130';

const context = (extra: Partial<AnalyticsRequestContext> = {}): AnalyticsRequestContext => ({
	userId: null,
	role: null,
	ip: '10.0.0.1',
	userAgent: BROWSER,
	ownHost: 'ngalg.dev',
	...extra,
});

const pageView = (path: string, referrer: string | null = null): ClientAnalyticsEvent => ({
	name: 'PAGE_VIEW',
	path,
	referrer,
});

function track(repo: InMemoryAnalyticsRepository, at = NOW): TrackEventsUseCase {
	return new TrackEventsUseCase(repo, SECRET, () => at);
}

describe('TrackEventsUseCase', () => {
	it('пишет события: путь без query, внешний реферер, урок по UUID', async () => {
		const repo = new InMemoryAnalyticsRepository();
		const accepted = await track(repo).execute(
			[
				pageView(
					'/course/?token=secret#top',
					'https://www.google.com/search?q=angular',
				),
				{ name: 'LESSON_OPEN', path: '/course/lesson', lessonId: LESSON.toUpperCase() },
			],
			context({ userId: 'u1' }),
		);

		expect(accepted).toBe(2);
		expect(repo.events).toMatchObject([
			{ name: 'PAGE_VIEW', path: '/course', referrerHost: 'google.com', userId: 'u1' },
			{ name: 'LESSON_OPEN', lessonId: LESSON, referrerHost: null },
		]);
	});

	it('админ и боты не учитываются', async () => {
		const repo = new InMemoryAnalyticsRepository();
		await expect(
			track(repo).execute([pageView('/')], context({ role: 'ADMIN' })),
		).resolves.toBe(0);
		await expect(
			track(repo).execute([pageView('/')], context({ userAgent: 'Googlebot/2.1' })),
		).resolves.toBe(0);
		await expect(
			track(repo).execute([pageView('/')], context({ userAgent: null })),
		).resolves.toBe(0);
		expect(repo.events).toHaveLength(0);
	});

	it('неизвестные события и чужие пути отбрасываются, пачка ограничена', async () => {
		const repo = new InMemoryAnalyticsRepository();
		const junk = [
			{ name: 'HACK', path: '/' } as unknown as ClientAnalyticsEvent,
			pageView('https://evil.example/'),
			pageView('//evil.example'),
		];
		const many = Array.from({ length: ANALYTICS_RULE.MAX_BATCH + 5 }, () => pageView('/'));

		await expect(track(repo).execute(junk, context())).resolves.toBe(0);
		await expect(track(repo).execute(many, context())).resolves.toBe(
			ANALYTICS_RULE.MAX_BATCH,
		);
	});
});

describe('политика аналитики', () => {
	it('хэш посетителя меняется каждый день и зависит от секрета', () => {
		const today = visitorHash(SECRET, '2026-11-02', '1.1.1.1', BROWSER);
		expect(today).toHaveLength(ANALYTICS_RULE.VISITOR_HASH_LENGTH);
		expect(visitorHash(SECRET, '2026-11-02', '1.1.1.1', BROWSER)).toBe(today);
		expect(visitorHash(SECRET, '2026-11-03', '1.1.1.1', BROWSER)).not.toBe(today);
		expect(visitorHash('other', '2026-11-02', '1.1.1.1', BROWSER)).not.toBe(today);
		expect(visitorHash(SECRET, '2026-11-02', null, null)).toHaveLength(16);
	});

	it.each([
		['/', '/'],
		['/course///', '/course'],
		[' /legal/privacy?x=1 ', '/legal/privacy'],
		['course', null],
		['//cdn.example', null],
	])('normalizePath(%p) → %p', (raw, expected) => {
		expect(normalizePath(raw)).toBe(expected);
	});

	it('длинный путь обрезается', () => {
		expect(normalizePath(`/${'a'.repeat(500)}`)).toHaveLength(
			ANALYTICS_RULE.PATH_MAX_LENGTH,
		);
	});

	it.each([
		[null, null],
		['', null],
		['not a url', null],
		['ftp://files.example', null],
		['https://ngalg.dev/course', null],
		['https://www.ngalg.dev/', null],
		['https://T.me/channel', 't.me'],
	])('referrerHost(%p) → %p', (raw, expected) => {
		expect(referrerHost(raw, 'ngalg.dev')).toBe(expected);
	});

	it('реферер без своего хоста считается внешним', () => {
		expect(referrerHost('https://habr.com/', null)).toBe('habr.com');
	});

	it('урок принимается только как UUID', () => {
		expect(normalizeLessonId('lesson-1')).toBeNull();
		expect(normalizeLessonId(undefined)).toBeNull();
		expect(normalizeLessonId(LESSON)).toBe(LESSON);
	});

	it('боты распознаются по User-Agent', () => {
		expect(isBotUserAgent('curl/8.0')).toBe(true);
		expect(isBotUserAgent('HeadlessChrome/130')).toBe(true);
		expect(isBotUserAgent(BROWSER)).toBe(false);
	});

	it('диапазон: от 1 до 180 дней, по умолчанию 30, начало — полночь UTC', () => {
		expect(analyticsRange(NOW).days).toBe(ANALYTICS_RULE.DEFAULT_DAYS);
		expect(analyticsRange(NOW, 0).days).toBe(1);
		expect(analyticsRange(NOW, 1000).days).toBe(ANALYTICS_RULE.MAX_DAYS);
		expect(analyticsRange(NOW, 1).from.toISOString()).toBe('2026-11-02T00:00:00.000Z');
		expect(analyticsRange(NOW, 7.9).days).toBe(7);
	});

	it('хранение — 180 дней', () => {
		expect(retentionCutoff(NOW).toISOString()).toBe('2026-05-06T12:00:00.000Z');
	});
});

describe('GetAnalyticsSummaryUseCase', () => {
	it('только для админа', async () => {
		const summary = new GetAnalyticsSummaryUseCase(new InMemoryAnalyticsRepository());
		await expect(summary.execute('USER')).rejects.toBeInstanceOf(
			AnalyticsForbiddenException,
		);
	});

	it('дашборд: дни без дыр, воронка по порядку, топы', async () => {
		const repo = new InMemoryAnalyticsRepository();
		repo.signups = 2;
		repo.signupProviders = [{ provider: 'YANDEX', count: 2 }];
		repo.lessonTitles.set(LESSON, { title: 'Сигналы', sequenceOrder: 28 });

		const yesterday = new Date('2026-11-01T10:00:00.000Z');
		await track(repo, yesterday).execute(
			[pageView('/', 'https://habr.com/post')],
			context({ ip: '1.1.1.1' }),
		);
		await track(repo).execute(
			[
				pageView('/'),
				pageView('/course'),
				{ name: 'LESSON_OPEN', path: '/course/lesson', lessonId: LESSON },
				{ name: 'VIDEO_START', path: '/course/lesson', lessonId: LESSON },
			],
			context({ ip: '2.2.2.2' }),
		);

		const summary = await new GetAnalyticsSummaryUseCase(repo, () => NOW).execute(
			'ADMIN',
			3,
		);

		expect(summary.daily.map((day) => day.date)).toEqual([
			'2026-10-31',
			'2026-11-01',
			'2026-11-02',
		]);
		expect(summary.daily.map((day) => day.pageViews)).toEqual([0, 1, 2]);
		expect(summary.totals).toEqual({ pageViews: 3, visitors: 2 });
		expect(summary.funnel.map((entry) => entry.step)).toEqual(FUNNEL_ORDER);
		expect(summary.funnel.slice(0, 3).map((entry) => entry.count)).toEqual([2, 1, 1]);
		expect(summary.topPages[0]).toEqual({ path: '/', views: 2 });
		expect(summary.topLessons).toEqual([
			{ lessonId: LESSON, title: 'Сигналы', sequenceOrder: 28, opens: 1 },
		]);
		expect(summary.referrers).toEqual([{ host: 'habr.com', visitors: 1 }]);
		expect(summary.signupsByProvider).toEqual([{ provider: 'YANDEX', count: 2 }]);
	});
});

describe('PurgeOldEventsUseCase', () => {
	it('удаляет события старше 180 дней', async () => {
		const repo = new InMemoryAnalyticsRepository();
		await track(repo, new Date('2026-01-01T00:00:00.000Z')).execute(
			[pageView('/')],
			context(),
		);
		await track(repo).execute([pageView('/')], context());

		await expect(new PurgeOldEventsUseCase(repo, () => NOW).execute()).resolves.toBe(1);
		expect(repo.events).toHaveLength(1);
	});
});
