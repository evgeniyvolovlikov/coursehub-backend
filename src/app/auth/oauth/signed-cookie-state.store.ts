import type { CookieOptions, Request, Response } from 'express';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

import type { AppConfig } from '@shared/config/app-config.service';

export type OAuthProviderName = 'google' | 'github' | 'yandex';

/**
 * Хранилище OAuth `state` + PKCE `code_verifier` в подписанной httpOnly-cookie.
 *
 * Зачем: без `state` атакующий может подсунуть жертве свой authorization code
 * (login CSRF) — жертва окажется залогинена в аккаунт атакующего. PKCE дополнительно
 * делает перехваченный code бесполезным без verifier.
 *
 * Почему cookie, а не express-session/Redis: API stateless, сессий нет; cookie живёт
 * минуты и привязана к браузеру, который начал вход — именно это и нужно проверить.
 *
 * Контракт passport-oauth2 определяется по АРИТИ методов (Function.length):
 *   store(req, verifier, state, meta, cb) — 5 аргументов → PKCE-режим;
 *   verify(req, state, cb)               — 3 аргумента; cb(null, verifier) при успехе.
 * Поэтому у методов нет параметров по умолчанию и rest-параметров.
 */

export interface SignedCookieStateStoreOptions {
	/** Имя провайдера — часть имени cookie, чтобы потоки Google/GitHub не пересекались */
	provider: string;
	/** Путь callback-маршрута: cookie уходит только туда */
	callbackPath: string;
	/** Ключ подписи (выводится из секрета приложения, см. deriveKey) */
	signingKey: Buffer;
	ttlMs: number;
	secure: boolean;
}

type StoreCallback = (err: Error | null, state?: string) => void;
type VerifyCallback = (
	err: Error | null,
	verifier: string | false,
	info?: { message: string },
) => void;

interface StatePayload {
	/** state */
	s: string;
	/** PKCE code_verifier */
	v: string;
	/** expiresAt, epoch ms */
	e: number;
}

const STATE_BYTES = 32;
// 32 байта в base64url = 43 символа; строгий формат защищает имя cookie от мусора из query
const STATE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
// Префикс state в имени cookie: несколько вкладок входа не перетирают друг друга
const COOKIE_STATE_PREFIX_LENGTH = 12;
const INVALID_STATE_MESSAGE = 'Invalid or expired OAuth state';

export function deriveStateSigningKey(appSecret: string): Buffer {
	// Отдельный ключ под отдельную цель (key separation): подпись state ≠ подпись JWT
	return createHmac('sha256', appSecret).update('ngalg:oauth-state:v1').digest();
}

export class SignedCookieStateStore {
	public constructor(private readonly options: SignedCookieStateStoreOptions) {}

	public store(
		req: Request,
		verifier: string,
		_state: unknown,
		_meta: unknown,
		callback: StoreCallback,
	): void {
		try {
			const state = randomBytes(STATE_BYTES).toString('base64url');
			const payload: StatePayload = {
				s: state,
				v: verifier,
				e: Date.now() + this.options.ttlMs,
			};

			this.response(req).cookie(this.cookieName(state), this.sign(payload), {
				...this.cookieOptions(),
				maxAge: this.options.ttlMs,
			});
			callback(null, state);
		} catch (error) {
			callback(error as Error);
		}
	}

	public verify(req: Request, providedState: string, callback: VerifyCallback): void {
		try {
			if (typeof providedState !== 'string' || !STATE_PATTERN.test(providedState)) {
				callback(null, false, { message: INVALID_STATE_MESSAGE });
				return;
			}

			const name = this.cookieName(providedState);
			const raw: unknown = (req.cookies as Record<string, unknown> | undefined)?.[name];
			// Cookie одноразовая: удаляем сразу, даже при неуспехе — повтор того же state невозможен
			this.response(req).clearCookie(name, this.cookieOptions());

			const payload = typeof raw === 'string' ? this.unsign(raw) : null;
			if (!payload || payload.e <= Date.now() || !safeEqual(payload.s, providedState)) {
				callback(null, false, { message: INVALID_STATE_MESSAGE });
				return;
			}
			// Строка вместо true → passport-oauth2 добавит code_verifier в запрос токена
			callback(null, payload.v);
		} catch (error) {
			callback(error as Error, false);
		}
	}

	private cookieName(state: string): string {
		return `oauth_${this.options.provider}_${state.slice(0, COOKIE_STATE_PREFIX_LENGTH)}`;
	}

	private cookieOptions(): CookieOptions {
		return {
			httpOnly: true,
			secure: this.options.secure,
			// lax обязателен: возврат с провайдера — кросс-сайтовая top-level GET-навигация,
			// strict-cookie браузер в этом запросе не отправит
			sameSite: 'lax',
			path: this.options.callbackPath,
		};
	}

	private sign(payload: StatePayload): string {
		const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
		return body + '.' + this.mac(body);
	}

	private unsign(value: string): StatePayload | null {
		const dot = value.lastIndexOf('.');
		if (dot <= 0) return null;
		const body = value.slice(0, dot);
		if (!safeEqual(value.slice(dot + 1), this.mac(body))) return null;

		try {
			const parsed = JSON.parse(
				Buffer.from(body, 'base64url').toString('utf8'),
			) as Partial<StatePayload>;
			return typeof parsed.s === 'string' &&
				typeof parsed.v === 'string' &&
				typeof parsed.e === 'number'
				? { s: parsed.s, v: parsed.v, e: parsed.e }
				: null;
		} catch {
			return null;
		}
	}

	private mac(body: string): string {
		return createHmac('sha256', this.options.signingKey).update(body).digest('base64url');
	}

	private response(req: Request): Response {
		// Express кладёт ссылку на response в req.res — store получает только req
		if (!req.res) throw new Error('Express response is not available on request');
		return req.res;
	}
}

// Сравнение за постоянное время: не даём подбирать подпись/state по времени ответа
function safeEqual(a: string, b: string): boolean {
	const left = Buffer.from(a);
	const right = Buffer.from(b);
	return left.length === right.length && timingSafeEqual(left, right);
}

/** Store для провайдера из типизированного конфига (общая фабрика для всех стратегий) */
export function createOAuthStateStore(
	config: AppConfig,
	provider: OAuthProviderName,
): SignedCookieStateStore {
	// Google и Яндекс необязательны (null без ключей), но стратегия, а с ней
	// и этот store, создаются только для настроенного провайдера (см. AuthModule)
	const providerConfig = config.oauth[provider];
	if (!providerConfig) {
		throw new Error(`OAuth-провайдер ${provider} не настроен: state store не создаётся`);
	}
	return new SignedCookieStateStore({
		provider,
		callbackPath: new URL(providerConfig.callbackUrl).pathname,
		signingKey: deriveStateSigningKey(config.auth.jwtSecret),
		ttlMs: config.oauth.stateTtlMs,
		secure: config.isProduction,
	});
}

/**
 * Добавляет state/PKCE к опциям стратегии. Типы @types/passport-* описывают store
 * без PKCE-сигнатуры (5 аргументов), а github2 типизирует `state` как string,
 * поэтому несоответствие типов изолировано в одном месте.
 */
export function withStateAndPkce<T extends object>(
	options: T,
	store: SignedCookieStateStore,
): T {
	return { ...options, state: true, pkce: true, store } as T;
}
