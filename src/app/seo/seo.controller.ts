import { Controller, Get, Header } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';

import { Public } from '@app/auth/decorators/public.decorator';

import { BuildRobotsUseCase, BuildSitemapUseCase } from '@domain/seo/use-cases/seo.use-cases';

import { AppConfig } from '@shared/config/app-config.service';

/** Поисковики перечитывают нечасто; час — и свежо, и без лишней нагрузки */
const CACHE_CONTROL = 'public, max-age=3600';

/**
 * robots.txt и sitemap.xml для сайта. Адрес сайта — CLIENT_URL. SSR-сервер фронтенда
 * проксирует /robots.txt и /sitemap.xml сюда (без SSR — то же самое делает nginx).
 */
@ApiTags('SEO')
@Public()
@SkipThrottle()
@Controller('seo')
export class SeoController {
	private readonly siteUrl: string;

	public constructor(
		private readonly sitemap: BuildSitemapUseCase,
		private readonly robots: BuildRobotsUseCase,
		config: AppConfig,
	) {
		this.siteUrl = config.http.clientUrl;
	}

	@Get('sitemap.xml')
	@Header('Content-Type', 'application/xml; charset=utf-8')
	@Header('Cache-Control', CACHE_CONTROL)
	@ApiOperation({ summary: 'sitemap.xml: главная и опубликованные курсы' })
	@ApiProduces('application/xml')
	@ApiOkResponse({ description: 'XML по протоколу sitemaps.org' })
	public async sitemapXml(): Promise<string> {
		return this.sitemap.execute(this.siteUrl);
	}

	@Get('robots.txt')
	@Header('Content-Type', 'text/plain; charset=utf-8')
	@Header('Cache-Control', CACHE_CONTROL)
	@ApiOperation({ summary: 'robots.txt' })
	@ApiProduces('text/plain')
	@ApiOkResponse({ description: 'Правила индексации и адрес sitemap' })
	public robotsTxt(): string {
		return this.robots.execute(this.siteUrl);
	}
}
