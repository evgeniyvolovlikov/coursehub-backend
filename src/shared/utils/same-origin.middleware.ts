import type { NextFunction, Request, Response } from 'express';

/** Методы, которые не меняют данные: их Origin не проверяем */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Защита от CSRF поверх SameSite=Lax: изменяющий запрос (POST, PUT, PATCH, DELETE) с
 * заголовком Origin чужого сайта или поддомена отклоняется 403. CORS не даёт прочитать
 * ответ, но сам запрос с cookie выполнился бы — например, logout-all или модерация отзыва.
 *
 * Без Origin запрос пропускается: браузеры ставят его на любой изменяющий запрос (и на
 * свой сайт тоже), а нет его у серверных клиентов — SSR фронтенда, smoke, e2e, curl.
 * Им cookie пользователя недоступны, так что CSRF через них невозможен.
 */
export function sameOriginMiddleware(
	clientUrl: string,
): (req: Request, res: Response, next: NextFunction) => void {
	const allowed = new URL(clientUrl).origin;
	return (req, res, next) => {
		const origin = req.headers.origin;
		if (SAFE_METHODS.has(req.method) || origin === undefined || origin === allowed) {
			next();
			return;
		}
		res.status(403).json({
			statusCode: 403,
			error: 'Forbidden',
			message: 'Запрос с другого сайта отклонён.',
		});
	};
}
