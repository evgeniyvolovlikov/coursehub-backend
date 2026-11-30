import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';

import type { Request } from 'express';
import { Strategy } from 'passport-jwt';

import type { UserRole } from '@domain/user/entities/user.entity';

import { RedisAccessTokenRevocationStore } from '@infrastructure/redis/access-token-revocation.store';

import { AppConfig } from '@shared/config/app-config.service';

import { COOKIE_ACCESS_TOKEN } from '../constants/auth.constants';

export interface JwtPayload {
	sub: string;
	role: UserRole;
	/**
	 * Момент выпуска в мс. Стандартный `iat` — в секундах, его точности не хватает:
	 * токен, выпущенный через 200 мс ПОСЛЕ отзыва, попал бы в ту же секунду и был бы отклонён.
	 */
	iatMs?: number;
}

// Поля, которые добавляет jsonwebtoken при подписи
interface SignedJwtPayload extends Partial<JwtPayload> {
	iat?: number;
}

const KNOWN_ROLES: readonly UserRole[] = ['USER', 'ADMIN'];
const MS_IN_SECOND = 1_000;

const fromAccessCookie = (request: Request): string | null => {
	const value: unknown = (request?.cookies as Record<string, unknown> | undefined)?.[
		COOKIE_ACCESS_TOKEN
	];
	return typeof value === 'string' ? value : null;
};

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
	public constructor(
		config: AppConfig,
		private readonly revocations: RedisAccessTokenRevocationStore,
	) {
		super({
			jwtFromRequest: fromAccessCookie,
			ignoreExpiration: false,
			algorithms: ['HS256'],
			secretOrKey: config.auth.jwtSecret,
			// issuer/audience: токен другого сервиса с тем же секретом не будет принят
			issuer: config.auth.jwtIssuer,
			audience: config.auth.jwtAudience,
		});
	}

	public async validate(payload: SignedJwtPayload): Promise<JwtPayload> {
		// Проверяем, что роль из токена — известное значение, а не произвольная строка
		if (
			typeof payload.sub !== 'string' ||
			payload.role === undefined ||
			!KNOWN_ROLES.includes(payload.role)
		) {
			throw new UnauthorizedException('Невалидный payload токена');
		}

		// Токены, выпущенные до этого обновления, не имеют iatMs — берём стандартный iat
		const issuedAtMs = payload.iatMs ?? (payload.iat ?? 0) * MS_IN_SECOND;
		if (await this.revocations.isRevoked(payload.sub, issuedAtMs)) {
			// Клиент получит 401, вызовет /auth/refresh и получит токен с актуальной ролью из БД
			throw new UnauthorizedException('Сессия отозвана, требуется обновление токена');
		}

		return { sub: payload.sub, role: payload.role };
	}
}
