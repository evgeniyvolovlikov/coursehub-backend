import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

import * as Sentry from '@sentry/node';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';

import { AppConfig } from '@shared/config/app-config.service';
import { sameOriginMiddleware } from '@shared/utils/same-origin.middleware';

import { AppModule } from './app/app.module';

const SENTRY_FLUSH_TIMEOUT_MS = 2_000;
const API_PREFIX = 'api';
const SWAGGER_PATH = 'api/docs';

function registerProcessHandlers(logger: Logger): void {
	// Забытый await / необработанный промис — баг, но не повод ронять инстанс со всеми
	// текущими запросами: фиксируем в логах и Sentry, процесс продолжает работу.
	process.on('unhandledRejection', (reason: unknown) => {
		Sentry.captureException(reason);
		logger.error({ err: reason }, 'Unhandled promise rejection');
	});

	// После uncaughtException состояние процесса не гарантировано (Node docs): корректно
	// только залогировать, дослать событие в Sentry и выйти. Docker (restart: unless-stopped)
	// поднимет чистый процесс.
	process.on('uncaughtException', (error: Error) => {
		Sentry.captureException(error);
		logger.error({ err: error }, 'Uncaught exception, shutting down');
		void Sentry.flush(SENTRY_FLUSH_TIMEOUT_MS).finally(() => process.exit(1));
	});
}

/**
 * Общая настройка HTTP-слоя: префикс, парсеры, безопасность, валидация, CORS.
 * Вынесена из bootstrap, чтобы E2E-тесты API поднимали приложение ровно с теми же
 * настройками, что и прод (иначе тест прошёл бы без helmet или ValidationPipe).
 */
export function configureApp(app: NestExpressApplication, config: AppConfig): void {
	app.setGlobalPrefix(API_PREFIX);
	app.useBodyParser('json', { limit: config.http.bodyLimit });
	if (config.http.trustProxy !== undefined) {
		// Без trust proxy за nginx/traefik req.ip = IP прокси → rate-limit общий на всех пользователей
		app.set('trust proxy', config.http.trustProxy);
	}

	app.use(helmet());
	// CSRF: изменяющие запросы только со своего сайта (Origin = CLIENT_URL)
	app.use(sameOriginMiddleware(config.http.clientUrl));
	app.use(cookieParser());

	app.useGlobalPipes(
		new ValidationPipe({
			whitelist: true,
			forbidNonWhitelisted: true,
			transform: true,
			// enableImplicitConversion убран намеренно: он превращает строку "false" в true
			// для boolean-полей. Числа из query приводятся явно через @Type(() => Number).
			stopAtFirstError: false,
		}),
	);

	app.enableCors({
		origin: config.http.clientUrl,
		credentials: true,
		// PUT — полная замена ресурса: уроки статьи, диапазоны модулей курса
		methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
	});
}

export async function bootstrap(): Promise<void> {
	const app = await NestFactory.create<NestExpressApplication>(AppModule, {
		bufferLogs: true,
	});

	const logger = app.get(Logger);
	app.useLogger(logger);
	registerProcessHandlers(logger);

	const config = app.get(AppConfig);
	configureApp(app, config);

	if (!config.isProduction) {
		const document = SwaggerModule.createDocument(
			app,
			new DocumentBuilder()
				.setTitle('NGALG API')
				.setVersion('1.0.0')
				.addBearerAuth(
					{ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
					'access-token',
				)
				.build(),
		);
		SwaggerModule.setup(SWAGGER_PATH, app, document, {
			swaggerOptions: { persistAuthorization: true },
		});
	}

	// SIGTERM от docker → onModuleDestroy: закрываются пул pg, Redis, таймеры
	app.enableShutdownHooks();

	await app.listen(config.http.port);
	logger.log(`NgAlg API is running on port ${config.http.port}`);
}
