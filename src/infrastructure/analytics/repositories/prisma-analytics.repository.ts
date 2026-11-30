import { Injectable } from '@nestjs/common';

import type {
	AnalyticsRange,
	DailyTraffic,
	FunnelStep,
	NewAnalyticsEvent,
	SignupsByProvider,
	TopLesson,
	TopPage,
	TopReferrer,
} from '@domain/analytics/entities/analytics.entity';
import type { IAnalyticsRepository } from '@domain/analytics/repositories/analytics.repository.interface';

import { PrismaService } from '../../database/prisma.service';

interface FunnelRow {
	visitors: number;
	lessonOpeners: number;
	videoStarters: number;
	videoCompleters: number;
	signups: number;
	certificates: number;
}

/**
 * Агрегаты — сырым SQL: count(DISTINCT …) FILTER и группировка по дню в Prisma API
 * не выражаются. Все значения идут параметрами tagged template ($queryRaw), не строкой.
 * "createdAt" — TIMESTAMP(3) в UTC (так пишет Prisma), поэтому to_char даёт день по UTC.
 */
@Injectable()
export class PrismaAnalyticsRepository implements IAnalyticsRepository {
	public constructor(private readonly prisma: PrismaService) {}

	public async insertEvents(events: readonly NewAnalyticsEvent[]): Promise<void> {
		await this.prisma.analyticsEvent.createMany({ data: [...events] });
	}

	public async dailyTraffic(range: AnalyticsRange): Promise<DailyTraffic[]> {
		return this.prisma.$queryRaw<DailyTraffic[]>`
			SELECT to_char("createdAt", 'YYYY-MM-DD') AS "date",
			       count(*)::int AS "pageViews",
			       count(DISTINCT "visitorHash")::int AS "visitors"
			FROM "analytics_events"
			WHERE "name" = 'PAGE_VIEW' AND "createdAt" BETWEEN ${range.from} AND ${range.to}
			GROUP BY 1
			ORDER BY 1`;
	}

	public async totals(
		range: AnalyticsRange,
	): Promise<{ pageViews: number; visitors: number }> {
		const [row] = await this.prisma.$queryRaw<{ pageViews: number; visitors: number }[]>`
			SELECT count(*)::int AS "pageViews",
			       count(DISTINCT "visitorHash")::int AS "visitors"
			FROM "analytics_events"
			WHERE "name" = 'PAGE_VIEW' AND "createdAt" BETWEEN ${range.from} AND ${range.to}`;
		return row ?? { pageViews: 0, visitors: 0 };
	}

	public async funnelCounts(range: AnalyticsRange): Promise<Record<FunnelStep, number>> {
		const [row] = await this.prisma.$queryRaw<FunnelRow[]>`
			SELECT
			  count(DISTINCT e."visitorHash")::int AS "visitors",
			  count(DISTINCT e."visitorHash") FILTER (WHERE e."name" = 'LESSON_OPEN')::int
			    AS "lessonOpeners",
			  count(DISTINCT e."visitorHash") FILTER (WHERE e."name" = 'VIDEO_START')::int
			    AS "videoStarters",
			  count(DISTINCT e."visitorHash") FILTER (WHERE e."name" = 'VIDEO_COMPLETE')::int
			    AS "videoCompleters",
			  (SELECT count(*)::int FROM "users" u
			    WHERE u."role" <> 'ADMIN' AND u."createdAt" BETWEEN ${range.from} AND ${range.to})
			    AS "signups",
			  (SELECT count(*)::int FROM "certificates" c
			    WHERE c."issuedAt" BETWEEN ${range.from} AND ${range.to})
			    AS "certificates"
			FROM "analytics_events" e
			WHERE e."createdAt" BETWEEN ${range.from} AND ${range.to}`;
		return {
			VISITORS: row?.visitors ?? 0,
			LESSON_OPENERS: row?.lessonOpeners ?? 0,
			VIDEO_STARTERS: row?.videoStarters ?? 0,
			VIDEO_COMPLETERS: row?.videoCompleters ?? 0,
			SIGNUPS: row?.signups ?? 0,
			CERTIFICATES: row?.certificates ?? 0,
		};
	}

	public async topPages(range: AnalyticsRange, limit: number): Promise<TopPage[]> {
		return this.prisma.$queryRaw<TopPage[]>`
			SELECT "path", count(*)::int AS "views"
			FROM "analytics_events"
			WHERE "name" = 'PAGE_VIEW' AND "createdAt" BETWEEN ${range.from} AND ${range.to}
			GROUP BY "path"
			ORDER BY "views" DESC, "path"
			LIMIT ${limit}`;
	}

	public async topLessons(range: AnalyticsRange, limit: number): Promise<TopLesson[]> {
		return this.prisma.$queryRaw<TopLesson[]>`
			SELECT l."id" AS "lessonId", l."title", l."sequenceOrder", count(*)::int AS "opens"
			FROM "analytics_events" e
			JOIN "lessons" l ON l."id" = e."lessonId"
			WHERE e."name" = 'LESSON_OPEN' AND e."createdAt" BETWEEN ${range.from} AND ${range.to}
			GROUP BY l."id", l."title", l."sequenceOrder"
			ORDER BY "opens" DESC, l."sequenceOrder"
			LIMIT ${limit}`;
	}

	public async topReferrers(range: AnalyticsRange, limit: number): Promise<TopReferrer[]> {
		return this.prisma.$queryRaw<TopReferrer[]>`
			SELECT "referrerHost" AS "host", count(DISTINCT "visitorHash")::int AS "visitors"
			FROM "analytics_events"
			WHERE "referrerHost" IS NOT NULL
			  AND "createdAt" BETWEEN ${range.from} AND ${range.to}
			GROUP BY "referrerHost"
			ORDER BY "visitors" DESC, "host"
			LIMIT ${limit}`;
	}

	public async signupsByProvider(range: AnalyticsRange): Promise<SignupsByProvider[]> {
		// Способ регистрации — самый ранний аккаунт пользователя (последующие — привязки
		// по email). LATERAL берёт ровно один аккаунт на пользователя по индексу accounts(userId)
		return this.prisma.$queryRaw<SignupsByProvider[]>`
			SELECT first."provider"::text AS "provider", count(*)::int AS "count"
			FROM "users" u
			JOIN LATERAL (
			  SELECT a."provider"
			  FROM "accounts" a
			  WHERE a."userId" = u."id"
			  ORDER BY a."createdAt", a."provider"
			  LIMIT 1
			) first ON true
			WHERE u."role" <> 'ADMIN' AND u."createdAt" BETWEEN ${range.from} AND ${range.to}
			GROUP BY 1
			ORDER BY "count" DESC, 1`;
	}

	public async deleteOlderThan(date: Date): Promise<number> {
		const { count } = await this.prisma.analyticsEvent.deleteMany({
			where: { createdAt: { lt: date } },
		});
		return count;
	}
}
