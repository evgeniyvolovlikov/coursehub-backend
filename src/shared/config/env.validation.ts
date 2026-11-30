import { Type, plainToInstance } from 'class-transformer';
import {
	IsEmail,
	IsEnum,
	IsIn,
	IsInt,
	IsNotEmpty,
	IsOptional,
	IsString,
	IsUrl,
	Matches,
	Max,
	Min,
	ValidateIf,
	validateSync,
} from 'class-validator';

export enum Environment {
	Development = 'development',
	Production = 'production',
	Test = 'test',
}

// Единицы времени вместо «магических» 604800000 по всему коду
export const MS = {
	SECOND: 1_000,
	MINUTE: 60_000,
	HOUR: 3_600_000,
	DAY: 86_400_000,
} as const;

const URL_OPTIONS = { require_tld: false, require_protocol: true };
const MIN_PROD_SECRET_LENGTH = 32;
const ABSOLUTE_PATH = /^\/(?!\/)/; // "/path", но не "//evil.com" (protocol-relative URL)
const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace'] as const;

/** Вход через Google включён, если задан GOOGLE_CLIENT_ID (пробелы не считаются) */
function hasGoogle(env: { GOOGLE_CLIENT_ID?: string }): boolean {
	return (env.GOOGLE_CLIENT_ID ?? '').trim() !== '';
}

/** Вход через Яндекс ID включён, если задан YANDEX_CLIENT_ID (пробелы не считаются) */
function hasYandex(env: { YANDEX_CLIENT_ID?: string }): boolean {
	return (env.YANDEX_CLIENT_ID ?? '').trim() !== '';
}

/** Вход через GitHub включён, если задан GITHUB_CLIENT_ID (пробелы не считаются) */
function hasGithub(env: { GITHUB_CLIENT_ID?: string }): boolean {
	return (env.GITHUB_CLIENT_ID ?? '').trim() !== '';
}

const FEATURE_FLAG = ['true', 'false'] as const;

/**
 * Единственный источник правды для настроек. Значения по умолчанию заданы здесь,
 * а не размазаны по контроллерам (раньше TTL 7 дней был захардкожен в 4 местах).
 */
export class EnvironmentVariables {
	@IsEnum(Environment)
	public NODE_ENV: Environment = Environment.Development;

	// --- HTTP ---
	// @Type явно: не полагаемся на design:type-метаданные (swc/tsc ведут себя по-разному)
	@Type(() => Number)
	@IsInt()
	@Min(1)
	@Max(65_535)
	public PORT = 3000;

	@IsUrl(URL_OPTIONS)
	public CLIENT_URL!: string;

	@IsString()
	public BODY_LIMIT = '2mb';

	@IsOptional()
	@IsString()
	public TRUST_PROXY?: string;

	@IsOptional()
	@IsIn(LOG_LEVELS)
	public LOG_LEVEL?: (typeof LOG_LEVELS)[number];

	// --- PostgreSQL ---
	@IsString()
	public DATABASE_URL!: string;

	@Type(() => Number)
	@IsInt()
	@Min(1)
	@Max(200)
	public DB_POOL_MAX = 20;

	@Type(() => Number)
	@IsInt()
	@Min(MS.SECOND)
	public DB_IDLE_TIMEOUT_MS = 30 * MS.SECOND;

	@Type(() => Number)
	@IsInt()
	@Min(100)
	public DB_CONNECTION_TIMEOUT_MS = 2 * MS.SECOND;

	// Защита от «зависших» запросов, держащих соединение пула бесконечно
	@Type(() => Number)
	@IsInt()
	@Min(MS.SECOND)
	public DB_STATEMENT_TIMEOUT_MS = 15 * MS.SECOND;

	// --- Redis / rate limit ---
	@IsString()
	public REDIS_URL!: string;

	@Type(() => Number)
	@IsInt()
	@Min(MS.SECOND)
	public THROTTLE_TTL_MS = MS.MINUTE;

	@Type(() => Number)
	@IsInt()
	@Min(1)
	public THROTTLE_LIMIT = 300;

	// Кэш дерева навигации; 0 — выключен. TTL — страховка, основная инвалидация — по записи
	@Type(() => Number)
	@IsInt()
	@Min(0)
	@Max(MS.DAY)
	public NAVIGATION_CACHE_TTL_MS = 5 * MS.MINUTE;

	// Медленный Redis не должен тормозить ответ: по таймауту идём в БД
	@Type(() => Number)
	@IsInt()
	@Min(10)
	@Max(5 * MS.SECOND)
	public CACHE_OP_TIMEOUT_MS = 200;

	// --- JWT / сессии ---
	@IsString()
	public JWT_SECRET!: string;

	@IsString()
	public JWT_ISSUER = 'ngalg-api';

	@IsString()
	public JWT_AUDIENCE = 'ngalg-client';

	@Type(() => Number)
	@IsInt()
	@Min(MS.MINUTE)
	public JWT_ACCESS_TTL_MS = 15 * MS.MINUTE;

	@Type(() => Number)
	@IsInt()
	@Min(MS.HOUR)
	public JWT_REFRESH_TTL_MS = 7 * MS.DAY;

	@Type(() => Number)
	@IsInt()
	@Min(0)
	@Max(MS.MINUTE)
	public REFRESH_REUSE_GRACE_MS = 10 * MS.SECOND;

	@Type(() => Number)
	@IsInt()
	@Min(MS.MINUTE)
	public REFRESH_CLEANUP_INTERVAL_MS = MS.HOUR;

	// --- Cookies / OAuth redirect ---
	@IsOptional()
	@IsString()
	public COOKIE_DOMAIN?: string;

	@Matches(ABSOLUTE_PATH)
	public REFRESH_COOKIE_PATH = '/api/auth';

	@Matches(ABSOLUTE_PATH)
	public OAUTH_REDIRECT_PATH = '/';

	// --- OAuth providers ---
	// Google — необязательный: GOOGLE_CLIENT_ID пуст — вход через Google выключен (кнопки
	// нет, /auth/google → 404). Задан ID — обязательны и секрет, и адрес возврата.
	@IsOptional() @IsString() public GOOGLE_CLIENT_ID?: string;
	@ValidateIf(hasGoogle) @IsString() @IsNotEmpty() public GOOGLE_CLIENT_SECRET?: string;
	@ValidateIf(hasGoogle) @IsUrl(URL_OPTIONS) public GOOGLE_CALLBACK_URL?: string;

	// Яндекс ID — по желанию, как Google: YANDEX_CLIENT_ID пуст — вход через Яндекс выключен
	@IsOptional() @IsString() public YANDEX_CLIENT_ID?: string;
	@ValidateIf(hasYandex) @IsString() @IsNotEmpty() public YANDEX_CLIENT_SECRET?: string;
	@ValidateIf(hasYandex) @IsUrl(URL_OPTIONS) public YANDEX_CALLBACK_URL?: string;
	// Логин Яндекса администратора: при входе под ним пользователь получает роль ADMIN
	// (и привязывается к админу, созданному seed'ом). Пусто — новых админов не назначаем
	@IsOptional() @IsString() public ADMIN_YANDEX_LOGIN?: string;

	// GitHub — по желанию, как Google: GITHUB_CLIENT_ID пуст — входа через GitHub нет
	// (кнопки нет, /auth/github → 404). В production GitHub и Google запрещены: с 07.07.2026
	// российский сайт не вправе авторизовать пользователей через иностранные сервисы
	// (149-ФЗ ст. 8, штраф — КоАП 13.55). Остаются для локальной разработки
	@IsOptional() @IsString() public GITHUB_CLIENT_ID?: string;
	@ValidateIf(hasGithub) @IsString() @IsNotEmpty() public GITHUB_CLIENT_SECRET?: string;
	@ValidateIf(hasGithub) @IsUrl(URL_OPTIONS) public GITHUB_CALLBACK_URL?: string;

	// Сколько живёт OAuth state/PKCE-cookie: время на экран согласия провайдера
	@Type(() => Number)
	@IsInt()
	@Min(MS.MINUTE)
	@Max(30 * MS.MINUTE)
	public OAUTH_STATE_TTL_MS = 10 * MS.MINUTE;

	// Куда вернуть пользователя при неудачном входе (?error=<code>); только путь — без open redirect
	@Matches(ABSOLUTE_PATH)
	public OAUTH_FAILURE_REDIRECT_PATH = '/login';

	// --- Почта (рассылка, этап 15) ---
	// Любой SMTP-провайдер: Unisender Go, Яндекс 360, Resend, Brevo… Не задан SMTP_HOST —
	// письма не уходят, а пишутся в лог (локальная разработка без почтового сервиса).
	@IsOptional()
	@IsString()
	public SMTP_HOST?: string;

	// 587 — STARTTLS, 465 — TLS сразу (secure включается автоматически)
	@Type(() => Number)
	@IsInt()
	@Min(1)
	@Max(65_535)
	public SMTP_PORT = 587;

	@IsOptional()
	@IsString()
	public SMTP_USER?: string;

	@IsOptional()
	@IsString()
	public SMTP_PASSWORD?: string;

	// «CourseHub <news@example.com>»; не задан — noreply@<домен CLIENT_URL>. Домен отправителя
	// должен быть подтверждён у провайдера (SPF/DKIM), иначе письма уйдут в спам.
	@IsOptional()
	@IsString()
	public MAIL_FROM?: string;

	// Пауза между письмами выпуска: лимиты провайдера на частоту отправки
	@Type(() => Number)
	@IsInt()
	@Min(0)
	@Max(10 * MS.SECOND)
	public NEWSLETTER_SEND_INTERVAL_MS = 200;

	// Рассылка выключена на старте: модуль не подключается — /api/newsletter/* отвечает 404,
	// фоновая отправка выпусков не запускается. Строка, а не boolean: env всегда строки,
	// а неявное приведение "false" → true здесь недопустимо. Включение — вместе с
	// FEATURES.newsletter на фронте
	@IsOptional()
	@IsIn(FEATURE_FLAG)
	public NEWSLETTER_ENABLED = 'false';

	// --- Функции, выключенные на старте (минимум персональных данных и публичного контента) ---
	// Выключенный модуль не подключается: его эндпоинты отвечают 404. Таблицы остаются.
	// Включать вместе с одноимённым флагом FEATURES во фронтенде. Строки — как NEWSLETTER_ENABLED
	@IsOptional()
	@IsIn(FEATURE_FLAG)
	public CERTIFICATES_ENABLED = 'false';

	@IsOptional()
	@IsIn(FEATURE_FLAG)
	public REVIEWS_ENABLED = 'false';

	// Комментарии под уроками и уведомления об ответах на них
	@IsOptional()
	@IsIn(FEATURE_FLAG)
	public COMMENTS_ENABLED = 'false';

	// Обращения из профиля и админка «Поддержка» (вместе с письмами о них)
	@IsOptional()
	@IsIn(FEATURE_FLAG)
	public SUPPORT_ENABLED = 'false';

	// Публичный профиль GET /api/profile/:username (имя, фамилия, аватар, «о себе» — без входа).
	// Это распространение ПДн (ст. 10.1 152-ФЗ, отдельное согласие); сайт его не использует
	@IsOptional()
	@IsIn(FEATURE_FLAG)
	public PUBLIC_PROFILE_ENABLED = 'false';

	// Имитация покупки только на изолированных development/test данных.
	@IsOptional()
	@IsIn(FEATURE_FLAG)
	public DEMO_PURCHASE_ENABLED = 'false';

	// --- Поддержка ---
	// Куда приходят уведомления о новых обращениях из профиля (ваша почта). Не задан —
	// обращения видны только в админке «Поддержка». Ответ пользователю уходит с MAIL_FROM
	@IsOptional()
	@ValidateIf((_config: EnvironmentVariables, value: unknown) => value !== '')
	@IsEmail()
	public SUPPORT_EMAIL?: string;

	// --- Observability ---
	@IsOptional()
	@IsString()
	public SENTRY_DSN?: string;
}

export function validate(raw: Record<string, unknown>): EnvironmentVariables {
	const config = plainToInstance(EnvironmentVariables, raw, {
		// env — всегда строки; здесь неявное приведение безопасно (boolean-полей нет)
		enableImplicitConversion: true,
		exposeDefaultValues: true,
	});

	const errors = validateSync(config, { skipMissingProperties: false });
	const problems = errors.map(
		(e) => e.property + ': ' + Object.values(e.constraints ?? {}).join(', '),
	);

	if (config.NODE_ENV === Environment.Production) {
		if (config.DEMO_PURCHASE_ENABLED === 'true') {
			problems.push('DEMO_PURCHASE_ENABLED: запрещён в production');
		}
		if ((config.JWT_SECRET ?? '').length < MIN_PROD_SECRET_LENGTH) {
			problems.push(
				`JWT_SECRET: в production минимум ${MIN_PROD_SECRET_LENGTH} символов`,
			);
		}
		if (!config.CLIENT_URL?.startsWith('https://')) {
			problems.push('CLIENT_URL: в production требуется https (secure cookies)');
		}
		// Иностранные сервисы авторизации запрещены для российских сайтов с 07.07.2026
		if (hasGithub(config) || hasGoogle(config)) {
			problems.push(
				'GITHUB_CLIENT_ID / GOOGLE_CLIENT_ID: в production вход через иностранные сервисы ' +
					'запрещён (149-ФЗ ст. 8) — оставьте их пустыми, вход через Яндекс ID',
			);
		}
		if (!hasYandex(config)) {
			problems.push(
				'YANDEX_CLIENT_ID: в production обязателен — других способов входа нет',
			);
		}
	}
	if (!hasYandex(config) && !hasGithub(config) && !hasGoogle(config)) {
		problems.push(
			'Не задан ни один способ входа: YANDEX_CLIENT_ID, GITHUB_CLIENT_ID или GOOGLE_CLIENT_ID',
		);
	}
	if (!hasGithub(config) && (config.GITHUB_CLIENT_SECRET ?? '').trim() !== '') {
		problems.push('GITHUB_CLIENT_SECRET задан без GITHUB_CLIENT_ID');
	}
	if (
		config.SMTP_HOST &&
		(config.SMTP_USER ? !config.SMTP_PASSWORD : !!config.SMTP_PASSWORD)
	) {
		problems.push('SMTP_USER и SMTP_PASSWORD задаются вместе');
	}
	if (!hasGoogle(config) && (config.GOOGLE_CLIENT_SECRET ?? '').trim() !== '') {
		problems.push('GOOGLE_CLIENT_SECRET задан без GOOGLE_CLIENT_ID');
	}
	if (!hasYandex(config) && (config.YANDEX_CLIENT_SECRET ?? '').trim() !== '') {
		problems.push('YANDEX_CLIENT_SECRET задан без YANDEX_CLIENT_ID');
	}
	if (config.JWT_ACCESS_TTL_MS >= config.JWT_REFRESH_TTL_MS) {
		problems.push('JWT_ACCESS_TTL_MS должен быть меньше JWT_REFRESH_TTL_MS');
	}

	if (problems.length > 0) {
		throw new Error('Config validation error: ' + problems.join('; '));
	}
	return config;
}
