import {
	Controller,
	Get,
	Param,
	ParseUUIDPipe,
	Req,
	Res,
	StreamableFile,
} from '@nestjs/common';
import {
	ApiNotFoundResponse,
	ApiOkResponse,
	ApiOperation,
	ApiProduces,
	ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import type { Request, Response } from 'express';

import { Public } from '@app/auth/decorators/public.decorator';

import { normalizeCertificateCode } from '@domain/certificate/utils/certificate-policy';
import type { OgCard } from '@domain/og/entities/og.entity';
import { OgTargetNotFoundException } from '@domain/og/exceptions/og.exceptions';
import {
	GetCertificateOgCardUseCase,
	GetCourseOgCardUseCase,
	GetLessonOgCardUseCase,
} from '@domain/og/use-cases/og.use-cases';

import { OgImageService } from './og-image.service';

/** Краулеры соцсетей кэшируют сами; браузеру — час, CDN — сутки с фоновым обновлением */
const CACHE_CONTROL = 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800';
/** Рендер — CPU: не даём одному IP перебирать варианты */
const OG_THROTTLE = { default: { limit: 60, ttl: 60_000 } };
const HTTP_NOT_MODIFIED = 304;

/**
 * PNG-превью 1200×630 для og:image / twitter:image. Публичные: краулеры приходят без
 * входа, поэтому отдаётся только то, что видно гостю. ETag + 304: повторный запрос
 * без изменений не рендерит и не гонит байты.
 */
@ApiTags('OG images')
@Public()
@Controller('og')
export class OgController {
	public constructor(
		private readonly courseCard: GetCourseOgCardUseCase,
		private readonly lessonCard: GetLessonOgCardUseCase,
		private readonly certificateCard: GetCertificateOgCardUseCase,
		private readonly images: OgImageService,
	) {}

	@Get('courses/:slug')
	@Throttle(OG_THROTTLE)
	@ApiOperation({ summary: 'Превью курса' })
	@ApiProduces('image/png')
	@ApiOkResponse({ description: 'PNG 1200×630' })
	@ApiNotFoundResponse({ description: 'Курс не найден или не опубликован' })
	public async course(
		@Param('slug') slug: string,
		@Req() req: Request,
		@Res({ passthrough: true }) res: Response,
	): Promise<StreamableFile | undefined> {
		return this.send(await this.courseCard.execute(slug), req, res);
	}

	@Get('lessons/:lessonId')
	@Throttle(OG_THROTTLE)
	@ApiOperation({ summary: 'Превью урока' })
	@ApiProduces('image/png')
	@ApiOkResponse({ description: 'PNG 1200×630' })
	@ApiNotFoundResponse({ description: 'Урок не найден или курс не опубликован' })
	public async lesson(
		@Param('lessonId', ParseUUIDPipe) lessonId: string,
		@Req() req: Request,
		@Res({ passthrough: true }) res: Response,
	): Promise<StreamableFile | undefined> {
		return this.send(await this.lessonCard.execute(lessonId), req, res);
	}

	@Get('certificates/:code')
	@Throttle(OG_THROTTLE)
	@ApiOperation({ summary: 'Превью сертификата', description: 'Регистр и дефисы не важны' })
	@ApiProduces('image/png')
	@ApiOkResponse({ description: 'PNG 1200×630' })
	@ApiNotFoundResponse({ description: 'Сертификата с таким кодом нет' })
	public async certificate(
		@Param('code') rawCode: string,
		@Req() req: Request,
		@Res({ passthrough: true }) res: Response,
	): Promise<StreamableFile | undefined> {
		const code = normalizeCertificateCode(rawCode);
		if (!code) throw new OgTargetNotFoundException('сертификата', rawCode);
		return this.send(await this.certificateCard.execute(code), req, res);
	}

	private send(card: OgCard, req: Request, res: Response): StreamableFile | undefined {
		const etag = this.images.etagOf(card);
		res.setHeader('ETag', etag);
		res.setHeader('Cache-Control', CACHE_CONTROL);
		if (req.get('if-none-match') === etag) {
			res.status(HTTP_NOT_MODIFIED);
			return undefined;
		}
		const { png } = this.images.image(card);
		res.setHeader('Content-Type', 'image/png');
		return new StreamableFile(png);
	}
}
