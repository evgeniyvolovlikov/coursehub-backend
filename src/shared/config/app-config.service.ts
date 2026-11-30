import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { Environment, type EnvironmentVariables } from './env.validation';

export interface HttpConfig {
	port: number;
	clientUrl: string;
	bodyLimit: string;
	trustProxy?: boolean | number | string;
	logLevel?: string;
}

export interface DatabaseConfig {
	url: string;
	poolMax: number;
	idleTimeoutMs: number;
	connectionTimeoutMs: number;
	statementTimeoutMs: number;
}

export interface AuthConfig {
	jwtSecret: string;
	jwtIssuer: string;
	jwtAudience: string;
	accessTtlMs: number;
	refreshTtlMs: number;
	refreshReuseGraceMs: number;
	refreshCleanupIntervalMs: number;
	cookieDomain?: string;
	refreshCookiePath: string;
	oauthRedirectPath: string;
}

export interface OAuthProviderConfig {
	clientId: string;
	clientSecret: string;
	callbackUrl: string;
}

export interface OAuthConfig {
	/** null — вход через Google не настроен (GOOGLE_CLIENT_ID пуст) */
	google: OAuthProviderConfig | null;
	/** null — вход через Яндекс ID не настроен (YANDEX_CLIENT_ID пуст) */
	yandex: OAuthProviderConfig | null;
	/** null — вход через GitHub не настроен (GITHUB_CLIENT_ID пуст; в production — всегда) */
	github: OAuthProviderConfig | null;
	stateTtlMs: number;
	failureRedirectPath: string;
	/** Логин Яндекса администратора в нижнем регистре; null — не задан */
	adminYandexLogin: string | null;
}

export interface CacheConfig {
	navigationTtlMs: number;
	opTimeoutMs: number;
}

export interface ThrottleConfig {
	ttlMs: number;
	limit: number;
}

export interface SupportConfig {
	/** null — уведомления о новых обращениях не отправляются */
	email: string | null;
}

export interface FeaturesConfig {
	/** GET /api/profile/:username — публичный профиль (распространение ПДн) */
	publicProfile: boolean;
	demoPurchase: boolean;
}

export interface MailConfig {
	/** null — SMTP не настроен: письма пишутся в лог */
	host: string | null;
	port: number;
	user?: string;
	password?: string;
	from: string;
	sendIntervalMs: number;
}

/**
 * Типизированная обёртка над ConfigService. Код больше не читает process.env напрямую
 * (раньше auth.constants и main.ts обходили валидацию) и не дублирует дефолты.
 * Секции вычисляются один раз и замораживаются.
 */
@Injectable()
export class AppConfig {
	public readonly isProduction: boolean;
	public readonly http: Readonly<HttpConfig>;
	public readonly database: Readonly<DatabaseConfig>;
	public readonly auth: Readonly<AuthConfig>;
	public readonly oauth: Readonly<OAuthConfig>;
	public readonly throttle: Readonly<ThrottleConfig>;
	public readonly cache: Readonly<CacheConfig>;
	public readonly mail: Readonly<MailConfig>;
	public readonly support: Readonly<SupportConfig>;
	public readonly features: Readonly<FeaturesConfig>;
	public readonly redisUrl: string;

	public constructor(config: ConfigService) {
		const get = <K extends keyof EnvironmentVariables>(key: K): EnvironmentVariables[K] =>
			config.get<EnvironmentVariables[K]>(key) as EnvironmentVariables[K];

		this.isProduction = get('NODE_ENV') === Environment.Production;
		this.redisUrl = get('REDIS_URL');

		this.http = Object.freeze({
			port: get('PORT'),
			clientUrl: get('CLIENT_URL'),
			bodyLimit: get('BODY_LIMIT'),
			trustProxy: AppConfig.parseTrustProxy(get('TRUST_PROXY')),
			logLevel: get('LOG_LEVEL'),
		});

		this.database = Object.freeze({
			url: get('DATABASE_URL'),
			poolMax: get('DB_POOL_MAX'),
			idleTimeoutMs: get('DB_IDLE_TIMEOUT_MS'),
			connectionTimeoutMs: get('DB_CONNECTION_TIMEOUT_MS'),
			statementTimeoutMs: get('DB_STATEMENT_TIMEOUT_MS'),
		});

		this.auth = Object.freeze({
			jwtSecret: get('JWT_SECRET'),
			jwtIssuer: get('JWT_ISSUER'),
			jwtAudience: get('JWT_AUDIENCE'),
			accessTtlMs: get('JWT_ACCESS_TTL_MS'),
			refreshTtlMs: get('JWT_REFRESH_TTL_MS'),
			refreshReuseGraceMs: get('REFRESH_REUSE_GRACE_MS'),
			refreshCleanupIntervalMs: get('REFRESH_CLEANUP_INTERVAL_MS'),
			cookieDomain: get('COOKIE_DOMAIN'),
			refreshCookiePath: get('REFRESH_COOKIE_PATH'),
			oauthRedirectPath: get('OAUTH_REDIRECT_PATH'),
		});

		// Стратегии больше не читают ConfigService.getOrThrow('GOOGLE_…') сами — один источник
		const googleId = get('GOOGLE_CLIENT_ID')?.trim();
		const google: OAuthProviderConfig | null = googleId
			? {
					clientId: googleId,
					clientSecret: get('GOOGLE_CLIENT_SECRET') ?? '',
					callbackUrl: get('GOOGLE_CALLBACK_URL') ?? '',
				}
			: null;
		const yandexId = get('YANDEX_CLIENT_ID')?.trim();
		const yandex: OAuthProviderConfig | null = yandexId
			? {
					clientId: yandexId,
					clientSecret: get('YANDEX_CLIENT_SECRET') ?? '',
					callbackUrl: get('YANDEX_CALLBACK_URL') ?? '',
				}
			: null;
		const githubId = get('GITHUB_CLIENT_ID')?.trim();
		const github: OAuthProviderConfig | null = githubId
			? {
					clientId: githubId,
					clientSecret: get('GITHUB_CLIENT_SECRET') ?? '',
					callbackUrl: get('GITHUB_CALLBACK_URL') ?? '',
				}
			: null;
		this.oauth = Object.freeze({
			google,
			yandex,
			github,
			stateTtlMs: get('OAUTH_STATE_TTL_MS'),
			failureRedirectPath: get('OAUTH_FAILURE_REDIRECT_PATH'),
			adminYandexLogin: get('ADMIN_YANDEX_LOGIN')?.trim().toLowerCase() || null,
		});

		this.throttle = Object.freeze({
			ttlMs: get('THROTTLE_TTL_MS'),
			limit: get('THROTTLE_LIMIT'),
		});

		this.cache = Object.freeze({
			navigationTtlMs: get('NAVIGATION_CACHE_TTL_MS'),
			opTimeoutMs: get('CACHE_OP_TIMEOUT_MS'),
		});

		this.mail = Object.freeze({
			host: get('SMTP_HOST')?.trim() || null,
			port: get('SMTP_PORT'),
			user: get('SMTP_USER'),
			password: get('SMTP_PASSWORD'),
			from: get('MAIL_FROM')?.trim() || AppConfig.defaultFrom(get('CLIENT_URL')),
			sendIntervalMs: get('NEWSLETTER_SEND_INTERVAL_MS'),
		});

		this.support = Object.freeze({
			email: get('SUPPORT_EMAIL')?.trim() || null,
		});

		// Модульные флаги (*_ENABLED) читает ConditionalModule в AppModule; здесь — флаги
		// отдельных эндпоинтов внутри включённых модулей
		this.features = Object.freeze({
			publicProfile: get('PUBLIC_PROFILE_ENABLED') === 'true',
			demoPurchase: !this.isProduction && get('DEMO_PURCHASE_ENABLED') === 'true',
		});
	}

	private static defaultFrom(clientUrl: string): string {
		let host = 'localhost';
		try {
			host = new URL(clientUrl).hostname;
		} catch {
			/* CLIENT_URL проверен валидацией; на всякий случай — localhost */
		}
		return `CourseHub <noreply@${host}>`;
	}

	// express принимает число хопов, boolean или список подсетей
	private static parseTrustProxy(raw?: string): boolean | number | string | undefined {
		if (raw === undefined || raw === '') return undefined;
		if (/^\d+$/.test(raw)) return Number(raw);
		if (raw === 'true' || raw === 'false') return raw === 'true';
		return raw;
	}
}
