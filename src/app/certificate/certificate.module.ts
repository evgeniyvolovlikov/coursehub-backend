import { Module } from '@nestjs/common';

import {
	GetCertificateByCodeUseCase,
	GetMyCertificateStateUseCase,
	IssueCertificateUseCase,
	ListMyCertificatesUseCase,
} from '@domain/certificate/use-cases/certificates.use-cases';
import { CERTIFICATE_REPOSITORY_TOKEN } from '@domain/shared/repository-tokens';

import { PrismaCertificateRepository } from '@infrastructure/certificate/repositories/prisma-certificate.repository';

import { provideUseCase } from '../app.providers';
import { CertificatesController } from './certificates.controller';

/** Сертификаты о прохождении курса (этап 13) */
@Module({
	controllers: [CertificatesController],
	providers: [
		{ provide: CERTIFICATE_REPOSITORY_TOKEN, useClass: PrismaCertificateRepository },
		provideUseCase(GetMyCertificateStateUseCase, CERTIFICATE_REPOSITORY_TOKEN),
		// now и random — значения по умолчанию (системные часы и node:crypto)
		provideUseCase(IssueCertificateUseCase, CERTIFICATE_REPOSITORY_TOKEN),
		provideUseCase(GetCertificateByCodeUseCase, CERTIFICATE_REPOSITORY_TOKEN),
		provideUseCase(ListMyCertificatesUseCase, CERTIFICATE_REPOSITORY_TOKEN),
	],
})
export class CertificateModule {}
