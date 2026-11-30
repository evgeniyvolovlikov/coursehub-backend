/**
 * Порт отзыва выданных access-токенов пользователя.
 *
 * Access-токен — stateless JWT: без отзыва смена роли или удаление аккаунта
 * вступают в силу только когда токен истечёт (до JWT_ACCESS_TTL_MS).
 * Реализация (Redis) хранит метку «токены, выданные раньше этого момента, недействительны».
 */
export interface AccessTokenRevoker {
	/**
	 * Делает недействительными все access-токены пользователя, выданные до текущего момента.
	 * Не бросает исключений: возвращает false, если отзыв применить не удалось
	 * (хранилище недоступно) — тогда старые токены доживут до своего TTL.
	 */
	revokeAllForUser(userId: string): Promise<boolean>;
}

export const ACCESS_TOKEN_REVOKER = Symbol('AccessTokenRevoker');
