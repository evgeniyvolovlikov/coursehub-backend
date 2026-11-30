// Параметры сессий приходят из конфигурации через DI, а не захардкожены в use-case
export interface RefreshTokenPolicy {
	ttlMs: number;
	/** Окно, в котором повторное предъявление токена считается гонкой вкладок, а не кражей */
	reuseGraceMs: number;
}

export const REFRESH_TOKEN_POLICY = Symbol('RefreshTokenPolicy');
