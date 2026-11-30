import type { DomainLogger } from '@domain/shared/logger.port';

import type { UserEntity } from '../entities/user.entity';
import { InvalidRefreshTokenException } from '../exceptions/invalid-refresh-token.exception';
import type { RefreshTokenPolicy } from '../refresh-token-policy';
import type { IUserRepository } from '../repositories/user.repository.interface';
import { hashOpaqueToken } from '../utils/opaque-token.util';
import type { IssueSessionUseCase, SessionMeta } from './issue-session.use-case';

/**
 * Ротация refresh-токена с reuse detection (OAuth 2.0 Security BCP):
 *  - токен одноразовый, атомарно помечается использованным;
 *  - повтор в пределах grace-окна = гонка двух вкладок → 401 без отзыва;
 *  - повтор позже = вероятная кража → отзываем всё семейство (все устройства этой сессии).
 * Use-case больше не зависит от @nestjs/common (Logger/UnauthorizedException).
 */
export class RefreshTokensUseCase {
	public constructor(
		private readonly userRepository: IUserRepository,
		private readonly policy: RefreshTokenPolicy,
		private readonly issueSession: IssueSessionUseCase,
		private readonly logger: DomainLogger,
	) {}

	public async execute(
		rawRefreshToken: string,
		meta: SessionMeta,
	): Promise<{ user: UserEntity; refreshToken: string }> {
		const now = new Date();
		const { claimed, record } = await this.userRepository.claimRefreshToken(
			hashOpaqueToken(rawRefreshToken),
			now,
		);

		if (!record) {
			this.logger.warn('Unknown refresh token presented', { ip: meta.ip });
			throw new InvalidRefreshTokenException('unknown');
		}

		if (!claimed) {
			// usedAt === null при !claimed возможен только в гонке — не наказываем пользователя
			const usedRecently =
				record.usedAt === null ||
				now.getTime() - record.usedAt.getTime() < this.policy.reuseGraceMs;
			if (usedRecently) {
				throw new InvalidRefreshTokenException('concurrent');
			}

			await this.userRepository.revokeRefreshTokenFamily(record.familyId);
			this.logger.warn('Refresh token reuse detected, session family revoked', {
				userId: record.userId,
				familyId: record.familyId,
				ip: meta.ip,
			});
			throw new InvalidRefreshTokenException('reused');
		}

		if (record.expiresAt <= now) {
			throw new InvalidRefreshTokenException('expired');
		}

		const user = await this.userRepository.findById(record.userId);
		if (!user) {
			throw new InvalidRefreshTokenException('user_deleted');
		}

		const refreshToken = await this.issueSession.execute(user.id, meta, record.familyId);
		return { user, refreshToken };
	}
}
