import { type ExecutionContext, Injectable, NotFoundException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

import type { Observable } from 'rxjs';

import { AppConfig } from '@shared/config/app-config.service';

/**
 * Вход через GitHub необязателен (в production запрещён 149-ФЗ): без GITHUB_CLIENT_ID
 * стратегия не регистрируется, и /auth/github отвечает 404, а не 500 «Unknown
 * authentication strategy». На callback-маршруте 404 превращает в редирект на фронт
 * OAuthCallbackExceptionFilter.
 */
@Injectable()
export class GithubAuthGuard extends AuthGuard('github') {
	public constructor(private readonly config: AppConfig) {
		super();
	}

	public override canActivate(
		context: ExecutionContext,
	): boolean | Promise<boolean> | Observable<boolean> {
		if (!this.config.oauth.github) {
			throw new NotFoundException('Вход через GitHub не настроен');
		}
		return super.canActivate(context);
	}
}
