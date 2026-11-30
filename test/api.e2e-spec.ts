import { NestFactory } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';

import request, { type Response } from 'supertest';

import { AppModule } from '@app/app.module';

import { AcquireDemoCourseUseCase } from '@domain/course/use-cases/acquire-demo-course.use-case';
import { SYLLABUS_MODULES } from '@domain/shared/curriculum/syllabus';
import { IssueSessionUseCase } from '@domain/user/use-cases/issue-session.use-case';

import { PrismaService } from '@infrastructure/database/prisma.service';

import { AppConfig } from '@shared/config/app-config.service';

import { configureApp } from '../src/bootstrap';

/**
 * E2E API: приложение поднимается с теми же настройками, что в проде (configureApp),
 * поверх базы после миграций и seed. Проверяется путь целиком: маршрут → guard →
 * валидация → use case → Prisma → PostgreSQL → ответ и cookie.
 */
const COURSE = process.env['SEED_COURSE_SLUG'] ?? 'regression-course';
const META = { userAgent: 'e2e', ip: '127.0.0.1' };

let app: NestExpressApplication;
let adminCookie: string;

const api = (): ReturnType<typeof request> => request(app.getHttpServer());

/** Set-Cookie ответа → { имя: значение } */
function cookiesOf(res: Response): Record<string, string> {
	const header = res.headers['set-cookie'] as unknown as string[] | undefined;
	return Object.fromEntries(
		(header ?? []).map((cookie) => {
			const [pair = ''] = cookie.split(';');
			const index = pair.indexOf('=');
			return [pair.slice(0, index), pair.slice(index + 1)];
		}),
	);
}

/** Администратор, созданный seed'ом (почту сайт не хранит — ищем по роли) */
async function adminId(): Promise<string> {
	const admin = await app.get(PrismaService).user.findFirstOrThrow({
		where: { role: 'ADMIN' },
		orderBy: { createdAt: 'asc' },
	});
	return admin.id;
}

/** Сессия админа, как после входа через Яндекс ID: refresh-токен в базе → refresh → cookie */
async function adminSession(): Promise<{ refresh: string; cookie: string }> {
	const refresh = await app.get(IssueSessionUseCase).execute(await adminId(), META);
	const res = await api()
		.post('/api/auth/refresh')
		.set('Cookie', `refresh_token=${refresh}`)
		.expect(200);
	const cookies = cookiesOf(res);
	return {
		refresh: cookies['refresh_token'] ?? '',
		cookie: `access_token=${cookies['access_token'] ?? ''}`,
	};
}

beforeAll(async () => {
	// NestFactory, а не @nestjs/testing: модуль подменять нечего, а пакет тестов
	// должен совпадать по мажорной версии с @nestjs/core
	app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: false });
	configureApp(app, app.get(AppConfig));
	await app.init();
	adminCookie = (await adminSession()).cookie;
});

afterAll(async () => {
	await app.close();
});

describe('служебное', () => {
	it('GET /api/health — процесс жив', async () => {
		await api().get('/api/health').expect(200);
	});

	it('GET /api/health/ready — база и Redis доступны', async () => {
		const res = await api().get('/api/health/ready').expect(200);
		expect(res.body.checks.database).toBe('up');
	});

	it('заголовки безопасности helmet', async () => {
		const res = await api().get('/api/health');
		expect(res.headers['x-content-type-options']).toBe('nosniff');
	});
});

describe('вход', () => {
	it('в списке способов входа только Яндекс ID', async () => {
		const res = await api().get('/api/auth/providers').expect(200);
		expect(res.body).toEqual({ providers: ['yandex'] });
	});

	it('без согласия на обработку ПДн вход не начинается — редирект на фронт с ошибкой', async () => {
		const res = await api().get('/api/auth/yandex').expect(302);
		expect(res.headers['location']).toContain('error=');
	});

	it('без cookie профиль недоступен', async () => {
		await api().get('/api/profile/me').expect(401);
	});

	it('изменяющий запрос с чужого сайта — 403 (CSRF), со своего — проходит', async () => {
		const origin = new URL(app.get(AppConfig).http.clientUrl).origin;
		await api().post('/api/auth/refresh').set('Origin', 'https://evil.example').expect(403);
		await api().post('/api/auth/refresh').set('Origin', origin).expect(401);
	});

	it('refresh без токена — 401', async () => {
		await api().post('/api/auth/refresh').expect(401);
	});

	it('refresh ротирует токен, старый повторно не принимается', async () => {
		const first = await app.get(IssueSessionUseCase).execute(await adminId(), META);

		const rotated = await api()
			.post('/api/auth/refresh')
			.set('Cookie', `refresh_token=${first}`)
			.expect(200);
		const next = cookiesOf(rotated)['refresh_token'];
		expect(next).toBeTruthy();
		expect(next).not.toBe(first);

		await api()
			.post('/api/auth/refresh')
			.set('Cookie', `refresh_token=${first}`)
			.expect(401);
	});

	it('logout чистит cookie сессии', async () => {
		const { refresh } = await adminSession();

		const res = await api()
			.post('/api/auth/logout')
			.set('Cookie', `refresh_token=${refresh}`)
			.expect(204);

		const cleared = (res.headers['set-cookie'] as unknown as string[]).join('\n');
		expect(cleared).toMatch(/access_token=;/);
		expect(cleared).toMatch(/refresh_token=;/);
	});
});

describe('курс', () => {
	it('гость видит курс только после публикации', async () => {
		// Локальная база может быть с опубликованным курсом, поэтому ожидание берётся из неё
		const prisma = app.get(PrismaService);
		const course = await prisma.course.findUniqueOrThrow({ where: { slug: COURSE } });
		await api()
			.get(`/api/courses/${COURSE}`)
			.expect(course.isPublished ? 200 : 404);
	});

	it('админ видит курс: 3 модуля и 6 уроков из seed', async () => {
		const res = await api()
			.get(`/api/courses/${COURSE}`)
			.set('Cookie', adminCookie)
			.expect(200);
		const body = res.body as {
			sections: { lessons: unknown[] }[];
			unsectionedLessons: unknown[];
		};
		const lessons =
			body.sections.reduce((sum, section) => sum + section.lessons.length, 0) +
			body.unsectionedLessons.length;

		expect(body.sections).toHaveLength(3);
		expect(lessons).toBe(6);
	});

	it('обзорная таблица из базы совпадает с силлабусом: 6 статей и итоги по модулям', async () => {
		const res = await api()
			.get(`/api/courses/${COURSE}/article-coverage`)
			.set('Cookie', adminCookie)
			.expect(200);
		const body = res.body as {
			totals: { articles: number };
			modules: { articlesCount: number }[];
		};

		expect(body.totals.articles).toBe(6);
		expect(body.modules.map((row) => row.articlesCount)).toEqual(
			SYLLABUS_MODULES.map((module) => module.articles),
		);
	});
});

describe('доступ и флаги функций', () => {
	it('админская аналитика: гость — 401, пользователь — 403, админ — 200', async () => {
		const userToken = app.get(JwtService).sign({
			sub: '00000000-0000-4000-8000-000000000001',
			role: 'USER',
			iatMs: Date.now(),
		});

		await api().get('/api/analytics/summary').expect(401);
		await api()
			.get('/api/analytics/summary')
			.set('Cookie', `access_token=${userToken}`)
			.expect(403);
		await api().get('/api/analytics/summary').set('Cookie', adminCookie).expect(200);
	});

	it('выключенные отзывы и комментарии отвечают 404', async () => {
		await api().get(`/api/courses/${COURSE}/reviews/summary`).expect(404);
		await api()
			.get('/api/courses/lessons/00000000-0000-4000-8000-000000000001/comments')
			.expect(404);
	});
});

describe('валидация', () => {
	it('лишнее поле в теле запроса — 400', async () => {
		await api()
			.patch('/api/profile/me')
			.set('Cookie', adminCookie)
			.send({ role: 'ADMIN' })
			.expect(400);
	});
});

describe('маркетплейс: авторство и каталог', () => {
	it('изолирует черновики, модули и уроки двух авторов', async () => {
		const prisma = app.get(PrismaService);
		const owner = await prisma.user.create({ data: { role: 'USER' } });
		const other = await prisma.user.create({ data: { role: 'USER' } });
		const cookieFor = (id: string): string =>
			`access_token=${app.get(JwtService).sign({
				sub: id,
				role: 'USER',
				iatMs: Date.now(),
			})}`;
		const ownerCookie = cookieFor(owner.id);
		const otherCookie = cookieFor(other.id);
		const slug = `marketplace-e2e-${owner.id}`;
		const dto = { slug, title: 'Demo course', description: 'Synthetic course' };

		try {
			await api().post('/api/courses').send(dto).expect(401);
			await api()
				.post('/api/courses')
				.set('Cookie', ownerCookie)
				.send({ ...dto, ownerId: other.id })
				.expect(400);
			await api()
				.post('/api/courses')
				.set('Cookie', ownerCookie)
				.send({ ...dto, isPublished: true })
				.expect(403);
			const created = await api()
				.post('/api/courses')
				.set('Cookie', ownerCookie)
				.send(dto)
				.expect(201);
			const course = created.body as {
				id: string;
				ownerId: string;
				isPublished: boolean;
				priceMinor: number;
			};
			expect(course.priceMinor).toBe(0);
			expect(course.ownerId).toBe(owner.id);
			expect(course.isPublished).toBe(false);

			await api().get(`/api/courses/${slug}`).expect(404);
			await api().get(`/api/courses/${slug}`).set('Cookie', otherCookie).expect(404);
			await api().get(`/api/courses/${slug}`).set('Cookie', ownerCookie).expect(200);
			const catalog = await api().get('/api/courses').expect(200);
			expect(catalog.body).not.toEqual(
				expect.arrayContaining([expect.objectContaining({ id: course.id })]),
			);
			await api().get('/api/courses/me/owned').expect(401);
			const owned = await api()
				.get('/api/courses/me/owned')
				.set('Cookie', ownerCookie)
				.expect(200);
			expect(owned.body).toEqual([
				expect.objectContaining({ id: course.id, isPublished: false }),
			]);
			const foreign = await api()
				.get('/api/courses/me/owned')
				.set('Cookie', otherCookie)
				.expect(200);
			expect(foreign.body).toEqual([]);

			await api()
				.patch(`/api/courses/${course.id}`)
				.set('Cookie', otherCookie)
				.send({ title: 'Forbidden change' })
				.expect(404);
			await api()
				.patch(`/api/courses/${course.id}`)
				.set('Cookie', ownerCookie)
				.send({ isPublished: true })
				.expect(403);
			await api()
				.patch(`/api/courses/${course.id}`)
				.set('Cookie', ownerCookie)
				.send({ title: 'Edited course' })
				.expect(200);

			for (const priceMinor of [-1, 1.5, 100_000_001, null, '100']) {
				await api()
					.patch(`/api/courses/${course.id}`)
					.set('Cookie', ownerCookie)
					.send({ priceMinor })
					.expect(400);
			}
			await api()
				.patch(`/api/courses/${course.id}`)
				.set('Cookie', otherCookie)
				.send({ priceMinor: 199_000 })
				.expect(404);
			const priced = await api()
				.patch(`/api/courses/${course.id}`)
				.set('Cookie', ownerCookie)
				.send({ priceMinor: 199_000 })
				.expect(200);
			expect(priced.body).toMatchObject({ priceMinor: 199_000 });
			const pricedSkeleton = await api()
				.get(`/api/courses/${slug}`)
				.set('Cookie', ownerCookie)
				.expect(200);
			expect(pricedSkeleton.body).toMatchObject({ priceMinor: 199_000 });

			const sectionResponse = await api()
				.post(`/api/courses/${course.id}/sections`)
				.set('Cookie', ownerCookie)
				.send({ title: 'Module 1', slug: 'module-1', orderIndex: 1 })
				.expect(201);
			const section = sectionResponse.body as { id: string };
			await api()
				.patch(`/api/courses/sections/${section.id}`)
				.set('Cookie', otherCookie)
				.send({ title: 'Forbidden change' })
				.expect(404);
			await api()
				.put(`/api/courses/${course.id}/module-ranges`)
				.set('Cookie', ownerCookie)
				.send({ modules: [{ sectionId: section.id, lessonFrom: 1, lessonTo: 1 }] })
				.expect(200);
			const lessonResponse = await api()
				.post(`/api/courses/${course.id}/lessons`)
				.set('Cookie', ownerCookie)
				.send({
					title: 'Demo lesson',
					sequenceOrder: 1,
					block: { type: 'TEXT', data: { format: 'MARKDOWN', content: 'Demo' } },
				})
				.expect(201);
			const lesson = lessonResponse.body as { id: string; sectionId: string };
			expect(lesson.sectionId).toBe(section.id);
			await api()
				.patch(`/api/courses/lessons/${lesson.id}`)
				.set('Cookie', otherCookie)
				.send({ title: 'Forbidden change' })
				.expect(404);
			await api()
				.get(`/api/courses/${slug}/lessons/${lesson.id}`)
				.set('Cookie', ownerCookie)
				.expect(200);
			await api()
				.get(`/api/courses/${slug}/lessons/${lesson.id}`)
				.set('Cookie', otherCookie)
				.expect(404);

			const moderationPath = `/api/courses/${course.id}/moderation`;
			await api().post(moderationPath).send({ action: 'SUBMIT' }).expect(401);
			await api()
				.post(moderationPath)
				.set('Cookie', otherCookie)
				.send({ action: 'SUBMIT' })
				.expect(404);

			const submitted = await api()
				.post(moderationPath)
				.set('Cookie', ownerCookie)
				.send({ action: 'SUBMIT' })
				.expect(200);
			expect(submitted.body).toMatchObject({
				status: 'PENDING_REVIEW',
				isPublished: false,
			});
			await api().get(`/api/courses/${slug}`).expect(404);
			await api()
				.get('/api/courses/moderation/pending')
				.set('Cookie', ownerCookie)
				.expect(403);
			const pending = await api()
				.get('/api/courses/moderation/pending')
				.set('Cookie', adminCookie)
				.expect(200);
			expect(pending.body).toEqual(
				expect.arrayContaining([
					expect.objectContaining({ id: course.id, priceMinor: 199_000 }),
				]),
			);
			await api()
				.patch(`/api/courses/lessons/${lesson.id}`)
				.set('Cookie', ownerCookie)
				.send({ title: 'Locked during review' })
				.expect(403);
			await api()
				.patch(`/api/courses/sections/${section.id}`)
				.set('Cookie', ownerCookie)
				.send({ title: 'Locked during review' })
				.expect(403);
			await api()
				.post(moderationPath)
				.set('Cookie', ownerCookie)
				.send({ action: 'APPROVE' })
				.expect(403);
			const rejected = await api()
				.post(moderationPath)
				.set('Cookie', adminCookie)
				.send({ action: 'REJECT' })
				.expect(200);
			expect(rejected.body).toMatchObject({ status: 'REJECTED', isPublished: false });
			await api()
				.patch(`/api/courses/lessons/${lesson.id}`)
				.set('Cookie', ownerCookie)
				.send({ title: 'Corrected lesson' })
				.expect(200);
			const submissions = await Promise.all(
				[1, 2].map(() =>
					api()
						.post(moderationPath)
						.set('Cookie', ownerCookie)
						.send({ action: 'SUBMIT' }),
				),
			);
			expect(submissions.map((response) => response.status).sort()).toEqual([200, 409]);
			const approved = await api()
				.post(moderationPath)
				.set('Cookie', adminCookie)
				.send({ action: 'APPROVE' })
				.expect(200);
			expect(approved.body).toMatchObject({
				status: 'PUBLISHED',
				isPublished: true,
				priceMinor: 199_000,
			});
			await api()
				.patch(`/api/courses/${course.id}`)
				.set('Cookie', ownerCookie)
				.send({ priceMinor: 0 })
				.expect(403);
			await api()
				.post(moderationPath)
				.set('Cookie', adminCookie)
				.send({ action: 'APPROVE' })
				.expect(409);
			const published = await api().get('/api/courses').expect(200);
			expect(published.body).toEqual(
				expect.arrayContaining([expect.objectContaining({ id: course.id })]),
			);
			await api()
				.patch(`/api/courses/lessons/${lesson.id}`)
				.set('Cookie', ownerCookie)
				.send({ title: 'Locked after publication' })
				.expect(403);
			await api().get(`/api/courses/${slug}/lessons/${lesson.id}`).expect(401);
			await api()
				.get(`/api/courses/${slug}/lessons/${lesson.id}`)
				.set('Cookie', otherCookie)
				.expect(403);
			await api().get('/api/courses/me/library').expect(401);
			const purchasePath = `/api/courses/${course.id}/demo-purchase`;
			await api().post(purchasePath).expect(401);
			if (app.get(AppConfig).features.demoPurchase) {
				await api().post(purchasePath).set('Cookie', otherCookie).expect(200);
			} else {
				await api().post(purchasePath).set('Cookie', otherCookie).expect(404);
			}
			// Проверяем доменную операцию на реальном PostgreSQL независимо от флага HTTP.
			const purchase = app.get(AcquireDemoCourseUseCase);
			await Promise.all([
				purchase.execute(course.id, other.id),
				purchase.execute(course.id, other.id),
			]);
			expect(
				await prisma.courseAccess.count({ where: { courseId: course.id, userId: other.id } }),
			).toBe(1);
			const library = await api()
				.get('/api/courses/me/library')
				.set('Cookie', otherCookie)
				.expect(200);
			expect(library.body).toEqual([
				expect.objectContaining({ id: course.id, isPublished: true }),
			]);
			await api()
				.get(`/api/courses/${slug}/lessons/${lesson.id}`)
				.set('Cookie', otherCookie)
				.expect(200);
		} finally {
			await prisma.course.deleteMany({
				where: { ownerId: { in: [owner.id, other.id] } },
			});
			await prisma.user.deleteMany({ where: { id: { in: [owner.id, other.id] } } });
		}
	});
});

describe('демонстрационный каталог', () => {
	it('отдаёт опубликованный шаблон и скрывает черновик от гостя', async () => {
		const catalog = await api().get('/api/courses').expect(200);
		const published = 'demo-project-management';
		const draft = 'demo-product-thinking';
		expect(catalog.body).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					slug: published,
					isPublished: true,
					status: 'PUBLISHED',
					priceMinor: 199_000,
				}),
			]),
		);
		expect(catalog.body).not.toEqual(
			expect.arrayContaining([expect.objectContaining({ slug: draft })]),
		);
		await api().get(`/api/courses/${draft}`).expect(404);
		for (const { slug, moduleCount, cookie } of [
			{ slug: published, moduleCount: 2, cookie: null },
			{ slug: draft, moduleCount: 1, cookie: adminCookie },
		]) {
			const query = api().get(`/api/courses/${slug}`);
			if (cookie) query.set('Cookie', cookie);
			const response = await query.expect(200);
			const course = response.body as {
				sections: {
					id: string;
					lessonFrom: number;
					lessonTo: number;
					lessons: {
						id: string;
						sectionId: string;
						sequenceOrder: number;
						isReady: boolean;
					}[];
				}[];
				unsectionedLessons: unknown[];
			};
			expect(course.sections).toHaveLength(moduleCount);
			expect(course.unsectionedLessons).toEqual([]);
			for (const [index, section] of course.sections.entries()) {
				expect(section.lessonFrom).toBe(index * 2 + 1);
				expect(section.lessonTo).toBe(index * 2 + 2);
				expect(section.lessons).toHaveLength(2);
				expect(section.lessons.map((lesson) => lesson.sequenceOrder)).toEqual([
					section.lessonFrom,
					section.lessonTo,
				]);
				for (const lesson of section.lessons) {
					expect(lesson.sectionId).toBe(section.id);
					expect(lesson.sequenceOrder).toBeGreaterThanOrEqual(section.lessonFrom);
					expect(lesson.sequenceOrder).toBeLessThanOrEqual(section.lessonTo);
					expect(lesson.isReady).toBe(true);
					const lessonQuery = api().get(`/api/courses/${slug}/lessons/${lesson.id}`);
					if (cookie) lessonQuery.set('Cookie', cookie);
					const detail = await lessonQuery.expect(200);
					expect(detail.body).toMatchObject({
						videoUrl: null,
						block: { type: 'TEXT' },
					});
				}
			}
		}
	});
});
