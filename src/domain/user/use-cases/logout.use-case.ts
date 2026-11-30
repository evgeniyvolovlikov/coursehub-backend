import type { IUserRepository } from '../repositories/user.repository.interface';
import { hashOpaqueToken } from '../utils/opaque-token.util';

export class LogoutUseCase {
	public constructor(private readonly userRepository: IUserRepository) {}

	// Отзываем всё семейство, а не один токен: иначе ранее украденный токен этой
	// сессии остаётся рабочим после выхода пользователя
	public async execute(rawRefreshToken: string | undefined): Promise<void> {
		if (!rawRefreshToken) return;
		await this.userRepository.revokeRefreshTokenFamilyByHash(
			hashOpaqueToken(rawRefreshToken),
		);
	}
}
