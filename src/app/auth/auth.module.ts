import { Module } from '@nestjs/common';
import { JwtModule, type JwtModuleOptions } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';

import type { Redis } from 'ioredis';

import { DOMAIN_LOGGER } from '@domain/shared/logger.port';
import { USER_REPOSITORY_TOKEN } from '@domain/shared/repository-tokens';
import { ACCESS_TOKEN_REVOKER } from '@domain/user/ports/access-token-revoker.port';
import {
	REFRESH_TOKEN_POLICY,
	type RefreshTokenPolicy,
} from '@domain/user/refresh-token-policy';
import { AuthenticateOAuthUseCase } from '@domain/user/use-cases/authenticate-oauth.use-case';
import { ChangeUserRoleUseCase } from '@domain/user/use-cases/change-user-role.use-case';
import { DeleteAccountUseCase } from '@domain/user/use-cases/delete-account.use-case';
import { IssueSessionUseCase } from '@domain/user/use-cases/issue-session.use-case';
import { LogoutAllUseCase } from '@domain/user/use-cases/logout-all.use-case';
import { LogoutUseCase } from '@domain/user/use-cases/logout.use-case';
import { RecordConsentUseCase } from '@domain/user/use-cases/record-consent.use-case';
import { RefreshTokensUseCase } from '@domain/user/use-cases/refresh-tokens.use-case';

import { RedisAccessTokenRevocationStore } from '@infrastructure/redis/access-token-revocation.store';
import { REDIS_CLIENT } from '@infrastructure/redis/redis.constants';
import { PrismaUserRepository } from '@infrastructure/user/repositories/prisma-user.repository';

import { AppConfig } from '@shared/config/app-config.service';

import { provideUseCase } from '../app.providers';
import { AdminUsersController } from './admin-users.controller';
import { AuthController } from './auth.controller';
import { AuthSessionService } from './services/auth-session.service';
import { RefreshTokenCleanupService } from './services/refresh-token-cleanup.service';
import { GithubStrategy } from './strategies/github.strategy';
import { GoogleStrategy } from './strategies/google.strategy';
import { JwtStrategy } from './strategies/jwt.strategy';
import { YandexStrategy } from './strategies/yandex.strategy';

const MS_IN_SECOND = 1_000;

@Module({
	imports: [
		PassportModule,
		JwtModule.registerAsync({
			inject: [AppConfig],
			useFactory: ({ auth }: AppConfig): JwtModuleOptions => ({
				secret: auth.jwtSecret,
				// Раньше: '15m' здесь и `${ms}ms` в контроллере — два источника правды для TTL
				signOptions: {
					algorithm: 'HS256',
					expiresIn: Math.floor(auth.accessTtlMs / MS_IN_SECOND),
					issuer: auth.jwtIssuer,
					audience: auth.jwtAudience,
				},
				verifyOptions: {
					algorithms: ['HS256'],
					issuer: auth.jwtIssuer,
					audience: auth.jwtAudience,
				},
			}),
		}),
	],
	controllers: [AuthController, AdminUsersController],
	providers: [
		JwtStrategy,
		{
			// Google необязателен: без GOOGLE_CLIENT_ID стратегию не создаём (passport-oauth2
			// падает на пустом clientID), маршруты /auth/google закрывает GoogleAuthGuard → 404
			provide: GoogleStrategy,
			useFactory: (
				config: AppConfig,
				authenticateOAuth: AuthenticateOAuthUseCase,
			): GoogleStrategy | null =>
				config.oauth.google ? new GoogleStrategy(config, authenticateOAuth) : null,
			inject: [AppConfig, AuthenticateOAuthUseCase],
		},
		{
			// Яндекс ID необязателен — как Google: без YANDEX_CLIENT_ID стратегии нет,
			// маршруты /auth/yandex закрывает YandexAuthGuard → 404
			provide: YandexStrategy,
			useFactory: (
				config: AppConfig,
				authenticateOAuth: AuthenticateOAuthUseCase,
			): YandexStrategy | null =>
				config.oauth.yandex ? new YandexStrategy(config, authenticateOAuth) : null,
			inject: [AppConfig, AuthenticateOAuthUseCase],
		},
		{
			// GitHub необязателен (в production запрещён): без GITHUB_CLIENT_ID стратегии нет,
			// маршруты /auth/github закрывает GithubAuthGuard → 404
			provide: GithubStrategy,
			useFactory: (
				config: AppConfig,
				authenticateOAuth: AuthenticateOAuthUseCase,
			): GithubStrategy | null =>
				config.oauth.github ? new GithubStrategy(config, authenticateOAuth) : null,
			inject: [AppConfig, AuthenticateOAuthUseCase],
		},
		AuthSessionService,
		RefreshTokenCleanupService,
		{ provide: USER_REPOSITORY_TOKEN, useClass: PrismaUserRepository },
		{
			// Один экземпляр: JwtStrategy проверяет отзыв, use-case'ы отзывают через доменный порт
			provide: RedisAccessTokenRevocationStore,
			useFactory: (redis: Redis, config: AppConfig): RedisAccessTokenRevocationStore =>
				new RedisAccessTokenRevocationStore(redis, {
					accessTtlMs: config.auth.accessTtlMs,
					opTimeoutMs: config.cache.opTimeoutMs,
				}),
			inject: [REDIS_CLIENT, AppConfig],
		},
		{ provide: ACCESS_TOKEN_REVOKER, useExisting: RedisAccessTokenRevocationStore },
		{
			provide: REFRESH_TOKEN_POLICY,
			useFactory: ({ auth }: AppConfig): RefreshTokenPolicy => ({
				ttlMs: auth.refreshTtlMs,
				reuseGraceMs: auth.refreshReuseGraceMs,
			}),
			inject: [AppConfig],
		},
		provideUseCase(IssueSessionUseCase, USER_REPOSITORY_TOKEN, REFRESH_TOKEN_POLICY),
		provideUseCase(
			RefreshTokensUseCase,
			USER_REPOSITORY_TOKEN,
			REFRESH_TOKEN_POLICY,
			IssueSessionUseCase,
			DOMAIN_LOGGER,
		),
		provideUseCase(LogoutUseCase, USER_REPOSITORY_TOKEN),
		provideUseCase(AuthenticateOAuthUseCase, USER_REPOSITORY_TOKEN, DOMAIN_LOGGER),
		provideUseCase(DeleteAccountUseCase, USER_REPOSITORY_TOKEN, ACCESS_TOKEN_REVOKER),
		provideUseCase(LogoutAllUseCase, USER_REPOSITORY_TOKEN, ACCESS_TOKEN_REVOKER),
		provideUseCase(ChangeUserRoleUseCase, USER_REPOSITORY_TOKEN, ACCESS_TOKEN_REVOKER),
		provideUseCase(RecordConsentUseCase, USER_REPOSITORY_TOKEN, DOMAIN_LOGGER),
	],
})
export class AuthModule {}
