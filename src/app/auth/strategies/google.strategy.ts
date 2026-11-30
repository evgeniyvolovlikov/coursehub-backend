import { Injectable, Logger } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';

import { Strategy } from 'passport-google-oauth20';

import type { UserEntity } from '@domain/user/entities/user.entity';
import { AuthenticateOAuthUseCase } from '@domain/user/use-cases/authenticate-oauth.use-case';

import { AppConfig, type OAuthProviderConfig } from '@shared/config/app-config.service';

import { createOAuthStateStore, withStateAndPkce } from '../oauth/signed-cookie-state.store';

interface GoogleProfile {
	id: string;
	displayName: string;
	photos?: { value: string }[];
}

/** Создаётся только при заданном GOOGLE_CLIENT_ID (см. AuthModule) */
function googleOptions(config: AppConfig): OAuthProviderConfig {
	if (!config.oauth.google) throw new Error('GoogleStrategy: GOOGLE_CLIENT_ID не задан');
	return config.oauth.google;
}

/** Только для локальной разработки (в production запрещён). Почту не запрашиваем */
@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
	private readonly logger = new Logger(GoogleStrategy.name);

	public constructor(
		config: AppConfig,
		private readonly authenticateOAuthUseCase: AuthenticateOAuthUseCase,
	) {
		super(
			// state + PKCE (S256): защита от login CSRF и от перехвата authorization code
			withStateAndPkce(
				{
					clientID: googleOptions(config).clientId,
					clientSecret: googleOptions(config).clientSecret,
					callbackURL: googleOptions(config).callbackUrl,
					scope: ['profile'],
				},
				createOAuthStateStore(config, 'google'),
			),
		);
	}

	public async validate(
		_accessToken: string,
		_refreshToken: string,
		profile: GoogleProfile,
		done: (error: Error | null, user?: UserEntity | false) => void,
	): Promise<void> {
		try {
			const user = await this.authenticateOAuthUseCase.execute({
				provider: 'GOOGLE',
				providerId: profile.id,
				displayName: profile.displayName,
				avatarUrl: profile.photos?.[0]?.value ?? null,
			});
			done(null, user);
		} catch (error) {
			this.logger.warn('Google OAuth failed: ' + (error as Error).message);
			done(error as Error, false);
		}
	}
}
