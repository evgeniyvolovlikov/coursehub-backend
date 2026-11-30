import { UserHasContentException } from '../exceptions/user-has-content.exception';
import { UserNotFoundException } from '../exceptions/user-not-found.exception';
import type { AccessTokenRevoker } from '../ports/access-token-revoker.port';
import type { IUserRepository } from '../repositories/user.repository.interface';

export class DeleteAccountUseCase {
	public constructor(
		private readonly userRepository: IUserRepository,
		private readonly accessTokenRevoker: AccessTokenRevoker,
	) {}

	/**
	 * Проверка контента — до любых изменений; сессии удаляются каскадом вместе с пользователем.
	 * Раньше access-токены удалённого пользователя продолжали работать до истечения TTL
	 * (JwtStrategy не обращается к БД) — теперь они отзываются сразу.
	 */
	public async execute(userId: string): Promise<void> {
		const user = await this.userRepository.findById(userId);
		if (!user) {
			throw new UserNotFoundException(userId);
		}

		if (await this.userRepository.hasAuthoredContent(userId)) {
			throw new UserHasContentException();
		}

		await this.userRepository.deleteById(userId);
		await this.accessTokenRevoker.revokeAllForUser(userId);
	}
}
