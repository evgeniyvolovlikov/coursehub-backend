export const COOKIE_ACCESS_TOKEN = 'access_token';
export const COOKIE_REFRESH_TOKEN = 'refresh_token';
/**
 * Редакция согласия на обработку ПДн между стартом входа и callback: сайт передаёт её
 * в ?consent= (кнопки входа неактивны без отмеченного согласия), callback записывает
 * в user_consents. Живёт столько же, сколько OAuth state
 */
export const COOKIE_OAUTH_CONSENT = 'oauth_consent';

// User-Agent хранится в refresh_tokens: обрезаем, чтобы клиент не мог раздувать таблицу
export const MAX_USER_AGENT_LENGTH = 512;

// Callback/refresh — точки злоупотреблений: лимит строже глобального (300/мин).
// Значение фиксировано в коде, т.к. декоратор @Throttle вычисляется до DI.
// 30, а не 5: лимит считается по IP, а за одним IP бывает целая аудитория (NAT вуза,
// офиса) и ноутбук с десятком вкладок, каждая из которых делает refresh после сна.
// Подбирать нечего: refresh-токен — 256 бит, OAuth защищён state + PKCE.
export const AUTH_THROTTLE = { default: { limit: 30, ttl: 60_000 } };
