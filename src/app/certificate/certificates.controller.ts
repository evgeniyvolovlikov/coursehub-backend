import { Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import {
	ApiBearerAuth,
	ApiForbiddenResponse,
	ApiNotFoundResponse,
	ApiOkResponse,
	ApiOperation,
	ApiTags,
	ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { CurrentUser } from '@app/auth/decorators/current-user.decorator';
import { Public } from '@app/auth/decorators/public.decorator';
import type { JwtPayload } from '@app/auth/strategies/jwt.strategy';

import type {
	CertificateActor,
	CertificateView,
	MyCertificateState,
} from '@domain/certificate/entities/certificate.entity';
import {
	GetCertificateByCodeUseCase,
	GetMyCertificateStateUseCase,
	IssueCertificateUseCase,
	ListMyCertificatesUseCase,
} from '@domain/certificate/use-cases/certificates.use-cases';

const toActor = (user: JwtPayload): CertificateActor => ({ id: user.sub, role: user.role });

/** Выпуск идемпотентен, но каждый вызов — несколько запросов в БД */
const ISSUE_THROTTLE = { default: { limit: 10, ttl: 60_000 } };
/** Публичная проверка: перебором кодов (≈2^59) ничего не найти, но и долбить не дадим */
const VERIFY_THROTTLE = { default: { limit: 30, ttl: 60_000 } };

/**
 * Сертификаты о прохождении курса. Получить — вошедшему, который отметил все уроки
 * курса; проверить подлинность по коду — кому угодно, без входа.
 */
@ApiTags('Certificates')
@Controller()
export class CertificatesController {
	public constructor(
		private readonly getMyState: GetMyCertificateStateUseCase,
		private readonly issueCertificate: IssueCertificateUseCase,
		private readonly getByCode: GetCertificateByCodeUseCase,
		private readonly listMine: ListMyCertificatesUseCase,
	) {}

	@Get('courses/:slug/certificate/me')
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Мой сертификат по курсу',
		description: 'Прогресс (пройдено/всего), можно ли получить и выданный сертификат',
	})
	@ApiOkResponse({ description: 'Состояние', type: Object })
	@ApiNotFoundResponse({ description: 'Курс не найден или не опубликован' })
	@ApiUnauthorizedResponse({ description: 'Только для вошедших' })
	public async myState(
		@Param('slug') slug: string,
		@CurrentUser() user: JwtPayload,
	): Promise<MyCertificateState> {
		return this.getMyState.execute(slug, toActor(user));
	}

	@Post('courses/:slug/certificate')
	@HttpCode(HttpStatus.OK)
	@Throttle(ISSUE_THROTTLE)
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Получить сертификат',
		description: 'Идемпотентно: повторный вызов вернёт уже выданный сертификат',
	})
	@ApiOkResponse({ description: 'Сертификат', type: Object })
	@ApiForbiddenResponse({ description: 'Пройдены не все уроки или запрашивает админ' })
	@ApiNotFoundResponse({ description: 'Курс не найден или не опубликован' })
	@ApiUnauthorizedResponse({ description: 'Только для вошедших' })
	public async issue(
		@Param('slug') slug: string,
		@CurrentUser() user: JwtPayload,
	): Promise<CertificateView> {
		return this.issueCertificate.execute(slug, toActor(user));
	}

	// Объявлен раньше certificates/:code: иначе «me» ушло бы в проверку кода
	@Get('certificates/me')
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'Мои сертификаты', description: 'Новые сверху' })
	@ApiOkResponse({ description: 'Список сертификатов', type: Object, isArray: true })
	@ApiUnauthorizedResponse({ description: 'Только для вошедших' })
	public async mine(@CurrentUser() user: JwtPayload): Promise<CertificateView[]> {
		return this.listMine.execute(toActor(user));
	}

	@Get('certificates/:code')
	@Public()
	@Throttle(VERIFY_THROTTLE)
	@ApiOperation({
		summary: 'Проверить сертификат по коду',
		description: 'Публично. Регистр и дефисы в коде не важны',
	})
	@ApiOkResponse({ description: 'Сертификат', type: Object })
	@ApiNotFoundResponse({ description: 'Сертификата с таким кодом нет' })
	public async verify(@Param('code') code: string): Promise<CertificateView> {
		return this.getByCode.execute(code);
	}
}
