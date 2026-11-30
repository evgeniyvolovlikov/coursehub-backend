import type { RefreshTokenPolicy } from '../refresh-token-policy';
import type { IUserRepository } from '../repositories/user.repository.interface';
import { generateOpaqueToken, hashOpaqueToken } from '../utils/opaque-token.util';

export interface SessionMeta {
	userAgent?: string | null;
	ip?: string | null;
}

/**
 * Выпуск refresh-токена — одна точка вместо двух копий (контроллер + RefreshTokensUseCase),
 * в которых TTL считался по-разному.
 */
export class IssueSessionUseCase {
	public constructor(
		private readonly userRepository: IUserRepository,
		private readonly policy: RefreshTokenPolicy,
	) {}

	/** @returns «сырой» токен для cookie; в БД сохраняется только хеш */
	public async execute(
		userId: string,
		meta: SessionMeta,
		familyId?: string,
	): Promise<string> {
		const token = generateOpaqueToken();
		await this.userRepository.saveRefreshToken({
			userId,
			tokenHash: hashOpaqueToken(token),
			expiresAt: new Date(Date.now() + this.policy.ttlMs),
			userAgent: meta.userAgent ?? null,
			ip: meta.ip ?? null,
			...(familyId ? { familyId } : {}),
		});
		return token;
	}
}
