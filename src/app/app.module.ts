import { Module } from '@nestjs/common';
import { ConditionalModule, ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

import type { Redis } from 'ioredis';
import { LoggerModule } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

import { JwtAuthGuard } from '@app/auth/guards/jwt-auth.guard';

import { PrismaModule } from '@infrastructure/database/prisma.module';
import { FailOpenThrottlerStorage } from '@infrastructure/redis/fail-open-throttler.storage';
import { REDIS_CLIENT } from '@infrastructure/redis/redis.constants';
import { RedisModule } from '@infrastructure/redis/redis.module';

import { AppConfig } from '@shared/config/app-config.service';
import { validate } from '@shared/config/env.validation';

import { AnalyticsModule } from './analytics/analytics.module';
import { ArticleModule } from './article/article.module';
import { AuthModule } from './auth/auth.module';
import { CertificateModule } from './certificate/certificate.module';
import { CoreModule } from './core/core.module';
import { CourseModule } from './course/course.module';
import { CurriculumModule } from './curriculum/curriculum.module';
import { CommentsModule } from './engagement/comments.module';
import { EngagementModule } from './engagement/engagement.module';
import { DomainExceptionFilter } from './filters/domain-exception.filter';
import { HealthModule } from './health/health.module';
import { NewsletterModule } from './newsletter/newsletter.module';
import { OgModule } from './og/og.module';
import { PlaybackModule } from './playback/playback.module';
import { ProfileModule } from './profile/profile.module';
import { ReviewModule } from './review/review.module';
import { SeoModule } from './seo/seo.module';
import { SupportModule } from './support/support.module';

/**
 * Функции, выключенные на старте: модуль подключается, только если <FLAG>=true.
 * Выключенный модуль не регистрирует ни контроллеров, ни фоновых задач — его эндпоинты
 * отвечают 404, таблицы в БД остаются. Значения флагов проверяет env.validation.
 */
type FeatureFlag =
	| 'NEWSLETTER_ENABLED'
	| 'CERTIFICATES_ENABLED'
	| 'REVIEWS_ENABLED'
	| 'COMMENTS_ENABLED'
	| 'SUPPORT_ENABLED';

const whenEnabled = (
	module: Parameters<typeof ConditionalModule.registerWhen>[0],
	flag: FeatureFlag,
): ReturnType<typeof ConditionalModule.registerWhen> =>
	ConditionalModule.registerWhen(module, (env: NodeJS.ProcessEnv) => env[flag] === 'true');

const MAX_REQUEST_ID_LENGTH = 64;
const REQUEST_ID_PATTERN = /^[\w.:-]+$/; // не пускаем в логи произвольный мусор из заголовка

@Module({
	imports: [
		ConfigModule.forRoot({
			isGlobal: true,
			cache: true,
			validate,
			// В контейнере переменные приходят из окружения; .env — только для локальной разработки
			ignoreEnvFile: process.env['NODE_ENV'] === 'production',
		}),
		CoreModule,
		LoggerModule.forRootAsync({
			imports: [CoreModule],
			inject: [AppConfig],
			useFactory: (config: AppConfig) => ({
				pinoHttp: {
					level: config.http.logLevel ?? (config.isProduction ? 'info' : 'debug'),
					genReqId: (req: IncomingMessage, res: ServerResponse): string => {
						const incoming = req.headers['x-request-id'];
						const id =
							typeof incoming === 'string' &&
							incoming.length <= MAX_REQUEST_ID_LENGTH &&
							REQUEST_ID_PATTERN.test(incoming)
								? incoming
								: randomUUID();
						res.setHeader('x-request-id', id);
						return id;
					},
					autoLogging: {
						ignore: (req: IncomingMessage): boolean =>
							(req.url ?? '').includes('/health'),
					},
					transport: config.isProduction
						? undefined
						: {
								target: 'pino-pretty',
								options: { singleLine: true, colorize: true },
							},
					redact: {
						paths: [
							'req.headers.authorization',
							'req.headers.cookie',
							'res.headers["set-cookie"]',
						],
						censor: '[HIDDEN]',
					},
					customErrorMessage: (_req: IncomingMessage, res: ServerResponse): string =>
						'HTTP request failed with status ' + res.statusCode,
				},
			}),
		}),
		PrismaModule,
		RedisModule,
		ThrottlerModule.forRootAsync({
			imports: [CoreModule],
			inject: [REDIS_CLIENT, AppConfig],
			useFactory: (redis: Redis, config: AppConfig) => ({
				throttlers: [{ ttl: config.throttle.ttlMs, limit: config.throttle.limit }],
				// Fail-open: падение Redis не превращает каждый запрос в 500
				storage: new FailOpenThrottlerStorage(redis),
			}),
		}),
		// EventEmitterModule удалён: не использовался ни одним модулем
		HealthModule,
		ArticleModule,
		AuthModule,
		CourseModule,
		// Связь «Статья → Урок → Модуль»; также импортируется ArticleModule и CourseModule
		CurriculumModule,
		// Просмотры и лайки уроков и статей — всегда
		EngagementModule,
		// Выключены на старте: публичные данные пользователей (имя, ник, аватар) и письма
		whenEnabled(CommentsModule, 'COMMENTS_ENABLED'),
		whenEnabled(ReviewModule, 'REVIEWS_ENABLED'),
		whenEnabled(CertificateModule, 'CERTIFICATES_ENABLED'),
		PlaybackModule,
		AnalyticsModule,
		OgModule,
		SeoModule,
		// Рассылка: подписка с подтверждением и выпуски (этап 15). На старте выключена:
		// подключается только при NEWSLETTER_ENABLED=true (код и таблицы остаются)
		whenEnabled(NewsletterModule, 'NEWSLETTER_ENABLED'),
		ProfileModule,
		// Обращения в поддержку из профиля, ответы из админки — выключены на старте
		whenEnabled(SupportModule, 'SUPPORT_ENABLED'),
	],
	providers: [
		// Порядок важен: сначала лимит (дёшево), потом JWT (криптография)
		{ provide: APP_GUARD, useClass: ThrottlerGuard },
		{ provide: APP_GUARD, useClass: JwtAuthGuard },
		{ provide: APP_FILTER, useClass: DomainExceptionFilter },
	],
})
export class AppModule {}
