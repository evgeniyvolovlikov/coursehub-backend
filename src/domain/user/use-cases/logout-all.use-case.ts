import type { AccessTokenRevoker } from '../ports/access-token-revoker.port';
import type { IUserRepository } from '../repositories/user.repository.interface';

/**
 * «Выйти на всех устройствах»: удаляет все refresh-сессии и сразу отзывает
 * действующие access-токены. Типовой сценарий — подозрение на кражу аккаунта.
 */
export class LogoutAllUseCase {
	public constructor(
		private readonly userRepository: IUserRepository,
		private readonly accessTokenRevoker: AccessTokenRevoker,
	) {}

	public async execute(userId: string): Promise<{ accessRevoked: boolean }> {
		// Сначала refresh: даже если Redis недоступен, новых access-токенов уже не выпустить
		await this.userRepository.revokeAllRefreshTokens(userId);
		const accessRevoked = await this.accessTokenRevoker.revokeAllForUser(userId);
		return { accessRevoked };
	}
}
