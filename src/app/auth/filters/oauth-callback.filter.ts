import {
	type ArgumentsHost,
	Catch,
	type ExceptionFilter,
	HttpException,
	HttpStatus,
	Injectable,
	Logger,
} from '@nestjs/common';

import * as Sentry from '@sentry/node';
import type { Request, Response } from 'express';

import { AppConfig } from '@shared/config/app-config.service';

export type OAuthErrorCode = 'access_denied' | 'auth_failed' | 'server_error';

/**
 * Callback открывается в браузере как полноценная страница (редирект с провайдера),
 * поэтому JSON `{"statusCode":401}` здесь — тупик для пользователя. Любую ошибку
 * переводим в редирект на фронт с машиночитаемым кодом: `/login?error=auth_failed`.
 * Причину наружу не раскрываем (state, email, токен) — она только в логах.
 */
@Injectable()
@Catch()
export class OAuthCallbackExceptionFilter implements ExceptionFilter {
	private readonly logger = new Logger('OAuthCallback');

	public constructor(private readonly config: AppConfig) {}

	public catch(exception: unknown, host: ArgumentsHost): void {
		const ctx = host.switchToHttp();
		const request = ctx.getRequest<Request>();
		const response = ctx.getResponse<Response>();
		const code = this.toErrorCode(exception, request);
		const reason = exception instanceof Error ? exception.message : String(exception);

		if (code === 'server_error') {
			// Сбой у нас или у провайдера (обмен code→token, БД) — это алерт, а не действие пользователя
			Sentry.captureException(exception);
			this.logger.error(
				{ err: exception, path: request.path },
				'OAuth callback failed: ' + reason,
			);
		} else {
			this.logger.warn(`OAuth login rejected (${code}): ${reason}`);
		}

		if (response.headersSent) return;

		const target = new URL(
			this.config.http.clientUrl + this.config.oauth.failureRedirectPath,
		);
		target.searchParams.set('error', code);
		response.redirect(HttpStatus.FOUND, target.toString());
	}

	private toErrorCode(exception: unknown, request: Request): OAuthErrorCode {
		// Пользователь нажал «Отмена» на экране согласия провайдера
		if (request.query['error'] === 'access_denied') return 'access_denied';

		// 401/403: неверный/просроченный state, нет подтверждённого email, отказ стратегии
		if (
			exception instanceof HttpException &&
			exception.getStatus() < HttpStatus.INTERNAL_SERVER_ERROR
		) {
			return 'auth_failed';
		}
		return 'server_error';
	}
}
