import { Module } from '@nestjs/common';

import {
	GetCertificateOgCardUseCase,
	GetCourseOgCardUseCase,
	GetLessonOgCardUseCase,
} from '@domain/og/use-cases/og.use-cases';
import { OG_REPOSITORY_TOKEN } from '@domain/shared/repository-tokens';

import { PrismaOgRepository } from '@infrastructure/og/prisma-og.repository';
import { ResvgOgRenderer } from '@infrastructure/og/resvg-og.renderer';

import { provideUseCase } from '../app.providers';
import { OgImageService } from './og-image.service';
import { OgController } from './og.controller';

/** OG-превью ссылок (этап 14): PNG из SVG через resvg */
@Module({
	controllers: [OgController],
	providers: [
		{ provide: OG_REPOSITORY_TOKEN, useClass: PrismaOgRepository },
		provideUseCase(GetCourseOgCardUseCase, OG_REPOSITORY_TOKEN),
		provideUseCase(GetLessonOgCardUseCase, OG_REPOSITORY_TOKEN),
		provideUseCase(GetCertificateOgCardUseCase, OG_REPOSITORY_TOKEN),
		ResvgOgRenderer,
		OgImageService,
	],
})
export class OgModule {}
