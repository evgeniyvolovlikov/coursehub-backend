import { Module } from '@nestjs/common';

import { BuildRobotsUseCase, BuildSitemapUseCase } from '@domain/seo/use-cases/seo.use-cases';
import { SEO_REPOSITORY_TOKEN } from '@domain/shared/repository-tokens';

import { PrismaSeoRepository } from '@infrastructure/seo/prisma-seo.repository';

import { provideUseCase } from '../app.providers';
import { SeoController } from './seo.controller';

/** robots.txt и sitemap.xml (этап 14) */
@Module({
	controllers: [SeoController],
	providers: [
		{ provide: SEO_REPOSITORY_TOKEN, useClass: PrismaSeoRepository },
		provideUseCase(BuildSitemapUseCase, SEO_REPOSITORY_TOKEN),
		{
			provide: BuildRobotsUseCase,
			useFactory: (): BuildRobotsUseCase => new BuildRobotsUseCase(),
		},
	],
})
export class SeoModule {}
