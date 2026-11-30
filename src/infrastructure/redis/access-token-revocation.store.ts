import { Logger } from '@nestjs/common';

import type { Redis } from 'ioredis';

import type { AccessTokenRevoker } from '@domain/user/ports/access-token-revoker.port';

import { rateLimited } from '@shared/utils/rate-limited.util';
import { withTimeout } from '@shared/utils/with-timeout.util';

export interface AccessTokenRevocationOptions {
	/** TTL метки = TTL access-токена: после него все «старые» токены истекли сами */
	accessTtlMs: number;
	opTimeoutMs: number;
}

const KEY_PREFIX = 'auth:revoked-before:';
// Запас на рассинхрон часов между инстансами API
const CLOCK_SKEW_MS = 60_000;

/**
 * Отзыв access-токенов через метку времени в Redis.
 *
 * Почему метка, а не чёрный список токенов (jti): один ключ на пользователя
 * отзывает сразу все его токены на всех устройствах, ключ живёт не дольше access TTL
 * и сам исчезает — Redis не растёт, миграция БД не нужна.
 *
 * Проверка — один GET на аутентифицированный запрос. Политика при недоступном Redis —
 * fail-open (токен принимается): так же устроены лимиты и кэш, и падение Redis
 * не разлогинивает всех пользователей. Окно риска ограничено JWT_ACCESS_TTL_MS.
 */
export class RedisAccessTokenRevocationStore implements AccessTokenRevoker {
	private readonly logger = new Logger('AccessTokenRevocation');
	private readonly warn = rateLimited((message: string) => this.logger.warn(message));

	public constructor(
		private readonly redis: Redis,
		private readonly options: AccessTokenRevocationOptions,
	) {}

	public async revokeAllForUser(userId: string): Promise<boolean> {
		try {
			await withTimeout(
				this.redis.set(
					KEY_PREFIX + userId,
					String(Date.now()),
					'PX',
					this.options.accessTtlMs + CLOCK_SKEW_MS,
				),
				this.options.opTimeoutMs,
				'revoke',
			);
			return true;
		} catch (error) {
			// Здесь лог без ограничения частоты: отзыв — редкое и важное событие
			this.logger.error(
				`Не удалось отозвать access-токены пользователя ${userId}: ` +
					(error as Error).message,
			);
			return false;
		}
	}

	/** true — токен выдан до отзыва и должен быть отклонён */
	public async isRevoked(userId: string, issuedAtMs: number): Promise<boolean> {
		try {
			const revokedBefore = await withTimeout(
				this.redis.get(KEY_PREFIX + userId),
				this.options.opTimeoutMs,
				'revocation check',
			);
			// Строгое «<»: токен, выданный в ту же миллисекунду после отзыва, остаётся валидным
			return revokedBefore !== null && issuedAtMs < Number(revokedBefore);
		} catch (error) {
			this.warn(
				'Проверка отзыва токенов пропущена, Redis недоступен: ' +
					(error as Error).message,
			);
			return false;
		}
	}
}
