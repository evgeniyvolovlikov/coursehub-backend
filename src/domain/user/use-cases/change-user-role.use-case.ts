import type { UserEntity, UserRole } from '../entities/user.entity';
import { CannotChangeOwnRoleException } from '../exceptions/cannot-change-own-role.exception';
import { UserNotFoundException } from '../exceptions/user-not-found.exception';
import type { AccessTokenRevoker } from '../ports/access-token-revoker.port';
import type { IUserRepository } from '../repositories/user.repository.interface';

export interface ChangeUserRoleResult {
	user: UserEntity;
	/**
	 * false — роль в БД изменена, но отозвать текущие access-токены не удалось
	 * (Redis недоступен): старая роль действует до истечения токена. Сообщаем это
	 * вызывающему явно, а не скрываем — для понижения прав это важно.
	 */
	accessRevoked: boolean;
}

export class ChangeUserRoleUseCase {
	public constructor(
		private readonly userRepository: IUserRepository,
		private readonly accessTokenRevoker: AccessTokenRevoker,
	) {}

	public async execute(
		actorId: string,
		targetUserId: string,
		role: UserRole,
	): Promise<ChangeUserRoleResult> {
		if (actorId === targetUserId) {
			throw new CannotChangeOwnRoleException();
		}

		const user = await this.userRepository.findById(targetUserId);
		if (!user) {
			throw new UserNotFoundException(targetUserId);
		}

		// Идемпотентность: повторный запрос не отзывает сессии без необходимости
		if (user.role === role) {
			return { user, accessRevoked: true };
		}

		const updated = await this.userRepository.updateRole(targetUserId, role);
		// Отзыв ПОСЛЕ записи в БД: refresh, вызванный клиентом в ответ на 401, уже прочитает новую роль.
		// Refresh-токены не трогаем — пользователь не разлогинивается, а просто получает новую роль.
		const accessRevoked = await this.accessTokenRevoker.revokeAllForUser(targetUserId);
		return { user: updated, accessRevoked };
	}
}
