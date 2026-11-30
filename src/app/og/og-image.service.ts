import { Injectable } from '@nestjs/common';

import { createHash } from 'node:crypto';

import type { OgCard } from '@domain/og/entities/og.entity';

import { OG_TEMPLATE_VERSION, renderOgSvg } from '@infrastructure/og/og-card.template';
import { ResvgOgRenderer } from '@infrastructure/og/resvg-og.renderer';

import { AppConfig } from '@shared/config/app-config.service';

/** Готовых PNG в памяти: ~60–120 КБ каждый, 200 штук — до ~25 МБ */
const CACHE_LIMIT = 200;
const BRAND = 'CourseHub';

export interface OgImage {
	etag: string;
	png: Buffer;
}

const hostOf = (url: string): string | null => {
	try {
		return new URL(url).hostname;
	} catch {
		return null;
	}
};

/**
 * Рендер превью с кэшем. Ключ кэша — ETag от содержимого карточки и версии шаблона:
 * поменялось название курса, рейтинг или вёрстка — новый ETag, старое изображение
 * просто вытесняется. Рендер (~50 мс CPU) делается один раз на вариант карточки.
 */
@Injectable()
export class OgImageService {
	private readonly cache = new Map<string, Buffer>();
	private readonly siteHost: string | null;

	public constructor(
		private readonly renderer: ResvgOgRenderer,
		config: AppConfig,
	) {
		this.siteHost = hostOf(config.http.clientUrl);
	}

	public etagOf(card: OgCard): string {
		const digest = createHash('sha1')
			.update(JSON.stringify({ card, v: OG_TEMPLATE_VERSION, host: this.siteHost }))
			.digest('hex')
			.slice(0, 20);
		return `"og-${digest}"`;
	}

	public image(card: OgCard): OgImage {
		const etag = this.etagOf(card);
		const cached = this.cache.get(etag);
		if (cached) {
			// LRU: переставляем в конец Map — вытесняются давно не запрошенные
			this.cache.delete(etag);
			this.cache.set(etag, cached);
			return { etag, png: cached };
		}
		const png = this.renderer.render(
			renderOgSvg(card, { siteHost: this.siteHost, brand: BRAND }),
		);
		this.cache.set(etag, png);
		if (this.cache.size > CACHE_LIMIT) {
			const oldest = this.cache.keys().next().value;
			if (oldest !== undefined) this.cache.delete(oldest);
		}
		return { etag, png };
	}
}
