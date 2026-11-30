import { type ExecutionContext, Injectable, NotFoundException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

import type { Observable } from 'rxjs';

import { AppConfig } from '@shared/config/app-config.service';

/**
 * Вход через Яндекс ID необязателен: без YANDEX_CLIENT_ID стратегия не регистрируется,
 * и /auth/yandex отвечает 404 (а не 500 «Unknown authentication strategy»).
 * На callback-маршруте 404 превращает в редирект на фронт OAuthCallbackExceptionFilter.
 */
@Injectable()
export class YandexAuthGuard extends AuthGuard('yandex') {
	public constructor(private readonly config: AppConfig) {
		super();
	}

	public override canActivate(
		context: ExecutionContext,
	): boolean | Promise<boolean> | Observable<boolean> {
		if (!this.config.oauth.yandex) {
			throw new NotFoundException('Вход через Яндекс ID не настроен');
		}
		return super.canActivate(context);
	}
}
