import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import type { CookieOptions, Request, Response } from 'express';

import type { UserEntity } from '@domain/user/entities/user.entity';
import type { SessionMeta } from '@domain/user/use-cases/issue-session.use-case';

import { AppConfig } from '@shared/config/app-config.service';

import {
	COOKIE_ACCESS_TOKEN,
	COOKIE_REFRESH_TOKEN,
	MAX_USER_AGENT_LENGTH,
} from '../constants/auth.constants';
import type { JwtPayload } from '../strategies/jwt.strategy';

/**
 * Всё, что касается транспорта сессии (JWT + cookies), в одном месте.
 * Раньше TTL и опции cookie вычислялись в контроллере трижды, а auth.constants
 * читал process.env в обход валидации конфигурации.
 */
@Injectable()
export class AuthSessionService {
	public constructor(
		private readonly jwtService: JwtService,
		private readonly config: AppConfig,
	) {}

	public setSessionCookies(
		res: Response,
		user: Pick<UserEntity, 'id' | 'role'>,
		refreshToken: string,
	): void {
		const payload: JwtPayload = {
			sub: user.id,
			role: user.role,
			// Точная метка выпуска: по ней JwtStrategy сравнивает токен с моментом отзыва
			iatMs: Date.now(),
		};
		// TTL, issuer, audience и алгоритм заданы один раз в JwtModule
		const accessToken = this.jwtService.sign(payload);

		res.cookie(COOKIE_ACCESS_TOKEN, accessToken, {
			...this.accessCookieOptions(),
			maxAge: this.config.auth.accessTtlMs,
		});
		res.cookie(COOKIE_REFRESH_TOKEN, refreshToken, {
			...this.refreshCookieOptions(),
			maxAge: this.config.auth.refreshTtlMs,
		});
	}

	public clearSessionCookies(res: Response): void {
		// Опции (path/domain) должны совпадать с выставленными, иначе браузер cookie не удалит
		res.clearCookie(COOKIE_ACCESS_TOKEN, this.accessCookieOptions());
		res.clearCookie(COOKIE_REFRESH_TOKEN, this.refreshCookieOptions());
	}

	public readRefreshToken(req: Request): string | undefined {
		const value: unknown = (req.cookies as Record<string, unknown> | undefined)?.[
			COOKIE_REFRESH_TOKEN
		];
		return typeof value === 'string' && value.length > 0 ? value : undefined;
	}

	public sessionMeta(req: Request): SessionMeta {
		return {
			userAgent: req.get('user-agent')?.slice(0, MAX_USER_AGENT_LENGTH) ?? null,
			ip: req.ip ?? null,
		};
	}

	private baseCookieOptions(): CookieOptions {
		const { cookieDomain } = this.config.auth;
		return {
			httpOnly: true,
			secure: this.config.isProduction,
			...(cookieDomain ? { domain: cookieDomain } : {}),
		};
	}

	private accessCookieOptions(): CookieOptions {
		// lax одинаково в dev и prod (раньше dev=strict, prod=lax — поведение различалось между средами)
		return { ...this.baseCookieOptions(), sameSite: 'lax', path: '/' };
	}

	private refreshCookieOptions(): CookieOptions {
		// strict + узкий path: refresh-cookie уходит только на /api/auth/*
		return {
			...this.baseCookieOptions(),
			sameSite: 'strict',
			path: this.config.auth.refreshCookiePath,
		};
	}
}
