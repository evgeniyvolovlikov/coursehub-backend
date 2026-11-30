import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';

import { Strategy } from 'passport-oauth2';

import type { UserEntity } from '@domain/user/entities/user.entity';
import { AuthenticateOAuthUseCase } from '@domain/user/use-cases/authenticate-oauth.use-case';

import { AppConfig, type OAuthProviderConfig } from '@shared/config/app-config.service';

import { createOAuthStateStore, withStateAndPkce } from '../oauth/signed-cookie-state.store';

/** Ответ https://login.yandex.ru/info?format=json — нужные нам поля */
interface YandexInfoResponse {
	id: string;
	login?: string;
	display_name?: string;
	real_name?: string;
	default_avatar_id?: string;
	is_avatar_empty?: boolean;
}

/** Профиль, который userProfile отдаёт в validate */
export interface YandexProfile {
	id: string;
	displayName: string;
	/** Логин Яндекса в нижнем регистре: по нему назначается администратор */
	login: string | null;
	avatarUrl: string | null;
}

const YANDEX_AUTHORIZE_URL = 'https://oauth.yandex.ru/authorize';
const YANDEX_TOKEN_URL = 'https://oauth.yandex.ru/token';
const YANDEX_INFO_URL = 'https://login.yandex.ru/info?format=json';
/** Аватар 200×200: https://yandex.ru/dev/id/doc/ru/user-information#avatar-access */
const YANDEX_AVATAR_URL = (avatarId: string): string =>
	`https://avatars.yandex.net/get-yapic/${encodeURIComponent(avatarId)}/islands-200`;
const YANDEX_API_TIMEOUT_MS = 5_000;

/** Создаётся только при заданном YANDEX_CLIENT_ID (см. AuthModule) */
function yandexOptions(config: AppConfig): OAuthProviderConfig {
	if (!config.oauth.yandex) throw new Error('YandexStrategy: YANDEX_CLIENT_ID не задан');
	return config.oauth.yandex;
}

/**
 * Вход через Яндекс ID. Готовой passport-стратегии с PKCE нет, поэтому — базовая
 * passport-oauth2 с адресами Яндекса и своим userProfile. Права приложения в
 * oauth.yandex.ru: «Доступ к логину, имени и фамилии, полу», «Доступ к портрету
 * пользователя». Почту не запрашиваем и не храним: пользователь находится по id Яндекса.
 */
@Injectable()
export class YandexStrategy extends PassportStrategy(Strategy, 'yandex') {
	private readonly logger = new Logger(YandexStrategy.name);

	public constructor(
		private readonly config: AppConfig,
		private readonly authenticateOAuthUseCase: AuthenticateOAuthUseCase,
	) {
		super(
			// state + PKCE (S256): Яндекс ID поддерживает code_challenge
			withStateAndPkce(
				{
					authorizationURL: YANDEX_AUTHORIZE_URL,
					tokenURL: YANDEX_TOKEN_URL,
					clientID: yandexOptions(config).clientId,
					clientSecret: yandexOptions(config).clientSecret,
					callbackURL: yandexOptions(config).callbackUrl,
					scope: ['login:info', 'login:avatar'],
				},
				createOAuthStateStore(config, 'yandex'),
			),
		);
	}

	/** passport-oauth2 вызывает после обмена code → token; результат приходит в validate */
	public override userProfile(
		accessToken: string,
		done: (error: Error | null, profile?: YandexProfile) => void,
	): void {
		void this.fetchProfile(accessToken).then(
			(profile) => done(null, profile),
			(error: unknown) => done(error as Error),
		);
	}

	public async validate(
		_accessToken: string,
		_refreshToken: string,
		profile: YandexProfile,
		done: (error: Error | null, user?: UserEntity | false) => void,
	): Promise<void> {
		try {
			const adminLogin = this.config.oauth.adminYandexLogin;
			const user = await this.authenticateOAuthUseCase.execute({
				provider: 'YANDEX',
				providerId: profile.id,
				displayName: profile.displayName,
				avatarUrl: profile.avatarUrl,
				grantAdmin: adminLogin !== null && profile.login === adminLogin,
			});
			done(null, user);
		} catch (error) {
			this.logger.warn('Yandex OAuth failed: ' + (error as Error).message);
			done(error as Error, false);
		}
	}

	private async fetchProfile(accessToken: string): Promise<YandexProfile> {
		const res = await fetch(YANDEX_INFO_URL, {
			headers: { Authorization: 'OAuth ' + accessToken },
			// Без таймаута зависший API Яндекса держал бы запрос пользователя бесконечно
			signal: AbortSignal.timeout(YANDEX_API_TIMEOUT_MS),
		});
		if (!res.ok) {
			throw new UnauthorizedException('Yandex info request failed: ' + res.status);
		}

		const info = (await res.json()) as YandexInfoResponse;
		const login = info.login?.trim().toLowerCase() || null;
		return {
			id: String(info.id),
			displayName:
				info.display_name?.trim() || info.real_name?.trim() || info.login?.trim() || '',
			login,
			avatarUrl:
				info.default_avatar_id && !info.is_avatar_empty
					? YANDEX_AVATAR_URL(info.default_avatar_id)
					: null,
		};
	}
}
