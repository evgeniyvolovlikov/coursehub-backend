import { type ExecutionContext, Injectable, NotFoundException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

import type { Observable } from 'rxjs';

import { AppConfig } from '@shared/config/app-config.service';

/**
 * Вход через Google необязателен: без GOOGLE_CLIENT_ID стратегия не регистрируется,
 * и /auth/google отвечает 404 (а не 500 «Unknown authentication strategy»).
 * На callback-маршруте 404 превращает в редирект на фронт OAuthCallbackExceptionFilter.
 */
@Injectable()
export class GoogleAuthGuard extends AuthGuard('google') {
	public constructor(private readonly config: AppConfig) {
		super();
	}

	public override canActivate(
		context: ExecutionContext,
	): boolean | Promise<boolean> | Observable<boolean> {
		if (!this.config.oauth.google) {
			throw new NotFoundException('Вход через Google не настроен');
		}
		return super.canActivate(context);
	}
}
