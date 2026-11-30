import { Injectable, Logger } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';

import { Strategy } from 'passport-github2';

import type { UserEntity } from '@domain/user/entities/user.entity';
import { AuthenticateOAuthUseCase } from '@domain/user/use-cases/authenticate-oauth.use-case';

import { AppConfig, type OAuthProviderConfig } from '@shared/config/app-config.service';

import { createOAuthStateStore, withStateAndPkce } from '../oauth/signed-cookie-state.store';

interface GithubProfile {
	id: string;
	displayName: string;
	username?: string;
	photos?: { value: string }[];
}

/** Создаётся только при заданном GITHUB_CLIENT_ID (см. AuthModule) */
function githubOptions(config: AppConfig): OAuthProviderConfig {
	if (!config.oauth.github) throw new Error('GithubStrategy: GITHUB_CLIENT_ID не задан');
	return config.oauth.github;
}

/** Только для локальной разработки (в production запрещён). Почту не запрашиваем */
@Injectable()
export class GithubStrategy extends PassportStrategy(Strategy, 'github') {
	private readonly logger = new Logger(GithubStrategy.name);

	public constructor(
		config: AppConfig,
		private readonly authenticateOAuthUseCase: AuthenticateOAuthUseCase,
	) {
		super(
			// state + PKCE (S256): GitHub поддерживает PKCE для OAuth Apps с 2025 года
			withStateAndPkce(
				{
					clientID: githubOptions(config).clientId,
					clientSecret: githubOptions(config).clientSecret,
					callbackURL: githubOptions(config).callbackUrl,
					// Публичный профиль без доступа к почте
					scope: [],
				},
				createOAuthStateStore(config, 'github'),
			),
		);
	}

	public async validate(
		_accessToken: string,
		_refreshToken: string,
		profile: GithubProfile,
		done: (error: Error | null, user?: UserEntity | false) => void,
	): Promise<void> {
		try {
			const displayName = profile.displayName?.trim() || profile.username?.trim() || '';
			const user = await this.authenticateOAuthUseCase.execute({
				provider: 'GITHUB',
				providerId: String(profile.id),
				displayName,
				avatarUrl: profile.photos?.[0]?.value ?? null,
			});
			done(null, user);
		} catch (error) {
			this.logger.warn('GitHub OAuth failed: ' + (error as Error).message);
			done(error as Error, false);
		}
	}
}
