import {
	BadRequestException,
	type CanActivate,
	type ExecutionContext,
	Injectable,
} from '@nestjs/common';

import type { Request, Response } from 'express';

import { isConsentVersion } from '@domain/user/utils/consent-policy';

import { AppConfig } from '@shared/config/app-config.service';

import { COOKIE_OAUTH_CONSENT } from '../constants/auth.constants';

/**
 * Старт входа (/auth/<провайдер>) только с согласием на обработку ПДн: сайт передаёт
 * принятую редакцию документа в ?consent=ГГГГ-ММ-ДД. Без неё вход не начинается —
 * OAuthCallbackExceptionFilter уводит на фронт с ?error=auth_failed.
 * Редакция кладётся в короткую cookie: callback (после экрана провайдера) запишет её
 * в user_consents. Подписывать не нужно — пользователь подтверждает своё же согласие.
 * Стоит ПЕРЕД guard'ом провайдера: тот сразу делает редирект.
 */
@Injectable()
export class OAuthConsentGuard implements CanActivate {
	public constructor(private readonly config: AppConfig) {}

	public canActivate(context: ExecutionContext): boolean {
		const http = context.switchToHttp();
		const request = http.getRequest<Request>();
		const version: unknown = request.query['consent'];
		if (!isConsentVersion(version)) {
			throw new BadRequestException('Нет согласия на обработку персональных данных');
		}

		const { cookieDomain } = this.config.auth;
		http.getResponse<Response>().cookie(COOKIE_OAUTH_CONSENT, version, {
			httpOnly: true,
			secure: this.config.isProduction,
			// lax: callback — переход верхнего уровня с сайта провайдера, cookie уходит
			sameSite: 'lax',
			path: '/api/auth',
			maxAge: this.config.oauth.stateTtlMs,
			...(cookieDomain ? { domain: cookieDomain } : {}),
		});
		return true;
	}
}
