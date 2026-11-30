import {
	Controller,
	Delete,
	Get,
	HttpCode,
	HttpStatus,
	Post,
	Req,
	Res,
	UseFilters,
	UseGuards,
} from '@nestjs/common';
import {
	ApiBearerAuth,
	ApiFoundResponse,
	ApiNoContentResponse,
	ApiOkResponse,
	ApiOperation,
	ApiTags,
	ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import type { Request, Response } from 'express';

import type { UserEntity } from '@domain/user/entities/user.entity';
import { InvalidRefreshTokenException } from '@domain/user/exceptions/invalid-refresh-token.exception';
import { DeleteAccountUseCase } from '@domain/user/use-cases/delete-account.use-case';
import { IssueSessionUseCase } from '@domain/user/use-cases/issue-session.use-case';
import { LogoutAllUseCase } from '@domain/user/use-cases/logout-all.use-case';
import { LogoutUseCase } from '@domain/user/use-cases/logout.use-case';
import { RecordConsentUseCase } from '@domain/user/use-cases/record-consent.use-case';
import { RefreshTokensUseCase } from '@domain/user/use-cases/refresh-tokens.use-case';

import { AppConfig } from '@shared/config/app-config.service';

import { AUTH_THROTTLE, COOKIE_OAUTH_CONSENT } from './constants/auth.constants';
import { CurrentUser } from './decorators/current-user.decorator';
import { Public } from './decorators/public.decorator';
import { OAuthCallbackExceptionFilter } from './filters/oauth-callback.filter';
import { GithubAuthGuard } from './guards/github-auth.guard';
import { GoogleAuthGuard } from './guards/google-auth.guard';
import { OAuthConsentGuard } from './guards/oauth-consent.guard';
import { YandexAuthGuard } from './guards/yandex-auth.guard';
import { AuthSessionService } from './services/auth-session.service';
import type { JwtPayload } from './strategies/jwt.strategy';

/** Слаг способа входа в адресе /api/auth/:provider */
type OAuthProviderSlug = 'yandex' | 'github' | 'google';

/**
 * Контроллер — тонкий адаптер HTTP ↔ use-case. Он больше не ходит в репозиторий напрямую
 * (раньше IUserRepository был внедрён в контроллер в обход domain) и не считает TTL.
 */
@ApiTags('Auth')
@Controller('auth')
export class AuthController {
	public constructor(
		private readonly session: AuthSessionService,
		private readonly config: AppConfig,
		private readonly issueSessionUseCase: IssueSessionUseCase,
		private readonly refreshTokensUseCase: RefreshTokensUseCase,
		private readonly logoutUseCase: LogoutUseCase,
		private readonly logoutAllUseCase: LogoutAllUseCase,
		private readonly deleteAccountUseCase: DeleteAccountUseCase,
		private readonly recordConsentUseCase: RecordConsentUseCase,
	) {}

	/**
	 * Какие способы входа включены на сервере — фронт рисует только эти кнопки.
	 * Порядок — порядок кнопок: Яндекс ID первым (основная аудитория в РФ), затем GitHub и
	 * Google — только в разработке: в production они запрещены (env.validation).
	 */
	@Public()
	@Get('providers')
	@ApiOperation({ summary: 'Включённые способы входа' })
	@ApiOkResponse({ description: '{ providers: ("yandex" | "github" | "google")[] }' })
	public providers(): { providers: OAuthProviderSlug[] } {
		const { oauth } = this.config;
		const enabled: [OAuthProviderSlug, boolean][] = [
			['yandex', oauth.yandex !== null],
			['github', oauth.github !== null],
			['google', oauth.google !== null],
		];
		return { providers: enabled.filter(([, on]) => on).map(([slug]) => slug) };
	}

	// Старт входа тоже лимитируем: каждый запрос выставляет state-cookie
	@Throttle(AUTH_THROTTLE)
	@Public()
	@Get('yandex')
	// Сначала согласие на обработку ПДн (?consent=), потом редирект к провайдеру;
	// без согласия — редирект на фронт с ошибкой, а не JSON-тупик
	@UseGuards(OAuthConsentGuard, YandexAuthGuard)
	@UseFilters(OAuthCallbackExceptionFilter)
	@ApiOperation({ summary: 'Yandex ID OAuth login' })
	@ApiFoundResponse({ description: 'Redirect to Yandex ID' })
	public yandexAuth(): void {
		// Пусто: YandexAuthGuard выполняет редирект на провайдера
	}

	@Throttle(AUTH_THROTTLE)
	@Public()
	@Get('yandex/callback')
	@UseGuards(YandexAuthGuard)
	// Ошибки callback (неверный state, отказ пользователя, сбой провайдера) → редирект на фронт
	@UseFilters(OAuthCallbackExceptionFilter)
	@ApiOperation({ summary: 'Yandex ID OAuth callback' })
	public async yandexAuthCallback(@Req() req: Request, @Res() res: Response): Promise<void> {
		await this.completeOAuthLogin(req, res);
	}

	// Старт входа тоже лимитируем: каждый запрос выставляет state-cookie
	@Throttle(AUTH_THROTTLE)
	@Public()
	@Get('google')
	// Сначала согласие на обработку ПДн (?consent=), потом редирект к провайдеру;
	// без согласия — редирект на фронт с ошибкой, а не JSON-тупик
	@UseGuards(OAuthConsentGuard, GoogleAuthGuard)
	@UseFilters(OAuthCallbackExceptionFilter)
	@ApiOperation({ summary: 'Google OAuth login' })
	@ApiFoundResponse({ description: 'Redirect to Google OAuth' })
	public googleAuth(): void {
		// Пусто: GoogleAuthGuard выполняет редирект на провайдера
	}

	@Throttle(AUTH_THROTTLE)
	@Public()
	@Get('google/callback')
	@UseGuards(GoogleAuthGuard)
	// Ошибки callback (неверный state, отказ пользователя, сбой провайдера) → редирект на фронт
	@UseFilters(OAuthCallbackExceptionFilter)
	@ApiOperation({ summary: 'Google OAuth callback' })
	public async googleAuthCallback(@Req() req: Request, @Res() res: Response): Promise<void> {
		await this.completeOAuthLogin(req, res);
	}

	// Старт входа тоже лимитируем: каждый запрос выставляет state-cookie
	@Throttle(AUTH_THROTTLE)
	@Public()
	@Get('github')
	// Сначала согласие на обработку ПДн (?consent=), потом редирект к провайдеру;
	// без согласия — редирект на фронт с ошибкой, а не JSON-тупик
	@UseGuards(OAuthConsentGuard, GithubAuthGuard)
	@UseFilters(OAuthCallbackExceptionFilter)
	@ApiOperation({ summary: 'GitHub OAuth login' })
	@ApiFoundResponse({ description: 'Redirect to GitHub OAuth' })
	public githubAuth(): void {
		// Пусто: GithubAuthGuard выполняет редирект на провайдера
	}

	@Throttle(AUTH_THROTTLE)
	@Public()
	@Get('github/callback')
	@UseGuards(GithubAuthGuard)
	// Ошибки callback (неверный state, отказ пользователя, сбой провайдера) → редирект на фронт
	@UseFilters(OAuthCallbackExceptionFilter)
	@ApiOperation({ summary: 'GitHub OAuth callback' })
	public async githubAuthCallback(@Req() req: Request, @Res() res: Response): Promise<void> {
		await this.completeOAuthLogin(req, res);
	}

	@Throttle(AUTH_THROTTLE)
	@Public()
	@Post('refresh')
	@HttpCode(HttpStatus.OK)
	@ApiOperation({ summary: 'Ротация refresh token и выпуск нового access token' })
	@ApiOkResponse({ description: 'Новые cookies установлены' })
	@ApiUnauthorizedResponse({
		description: 'Токен отсутствует, просрочен, отозван или переиспользован',
	})
	public async refresh(
		@Req() req: Request,
		// passthrough: Nest сам отправляет ответ — работают interceptors/filters, нет ручного res.json
		@Res({ passthrough: true }) res: Response,
	): Promise<{ success: true }> {
		const rawToken = this.session.readRefreshToken(req);
		try {
			if (!rawToken) throw new InvalidRefreshTokenException('missing');
			const { user, refreshToken } = await this.refreshTokensUseCase.execute(
				rawToken,
				this.session.sessionMeta(req),
			);
			this.session.setSessionCookies(res, user, refreshToken);
			return { success: true };
		} catch (error) {
			// Мёртвая сессия: чистим cookies, чтобы клиент не долбил refresh в цикле
			if (
				error instanceof InvalidRefreshTokenException &&
				error.reason !== 'concurrent'
			) {
				this.session.clearSessionCookies(res);
			}
			throw error;
		}
	}

	@Public()
	@Post('logout')
	@HttpCode(HttpStatus.NO_CONTENT)
	@ApiOperation({ summary: 'Выход: отзыв семейства refresh-токенов текущей сессии' })
	@ApiNoContentResponse()
	public async logout(
		@Req() req: Request,
		@Res({ passthrough: true }) res: Response,
	): Promise<void> {
		await this.logoutUseCase.execute(this.session.readRefreshToken(req));
		this.session.clearSessionCookies(res);
	}

	@Throttle(AUTH_THROTTLE)
	@Post('logout-all')
	@HttpCode(HttpStatus.OK)
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Выйти на всех устройствах',
		description: 'Удаляет все refresh-сессии и сразу отзывает действующие access-токены',
	})
	@ApiOkResponse({
		description: 'accessRevoked=false — access-токены доживут до TTL (Redis недоступен)',
	})
	public async logoutAll(
		@CurrentUser() user: JwtPayload,
		@Res({ passthrough: true }) res: Response,
	): Promise<{ accessRevoked: boolean }> {
		const result = await this.logoutAllUseCase.execute(user.sub);
		this.session.clearSessionCookies(res);
		return result;
	}

	// JwtAuthGuard глобальный (APP_GUARD) — повторный @UseGuards(JwtAuthGuard) не нужен
	@Delete('account')
	@HttpCode(HttpStatus.NO_CONTENT)
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'Удалить аккаунт' })
	@ApiNoContentResponse()
	public async deleteAccount(
		@CurrentUser() user: JwtPayload,
		@Res({ passthrough: true }) res: Response,
	): Promise<void> {
		await this.deleteAccountUseCase.execute(user.sub);
		this.session.clearSessionCookies(res);
	}

	private async completeOAuthLogin(req: Request, res: Response): Promise<void> {
		const user = req.user as UserEntity;
		const meta = this.session.sessionMeta(req);
		// Согласие — до выпуска сессии: сбой записи не оставит пользователя «вошедшим без согласия»
		await this.recordConsentUseCase.execute({
			userId: user.id,
			kind: 'PERSONAL_DATA',
			version: (req.cookies as Record<string, unknown> | undefined)?.[
				COOKIE_OAUTH_CONSENT
			],
			meta,
		});
		res.clearCookie(COOKIE_OAUTH_CONSENT, {
			path: '/api/auth',
			...(this.config.auth.cookieDomain ? { domain: this.config.auth.cookieDomain } : {}),
		});
		const refreshToken = await this.issueSessionUseCase.execute(user.id, meta);
		this.session.setSessionCookies(res, user, refreshToken);
		// Путь провалидирован в env (начинается с "/", не "//") — open redirect исключён
		res.redirect(this.config.http.clientUrl + this.config.auth.oauthRedirectPath);
	}
}
