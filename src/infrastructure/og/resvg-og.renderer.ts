import { Injectable, Logger } from '@nestjs/common';

import { Resvg } from '@resvg/resvg-js';
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { OG_WIDTH } from './og-card.template';

/** Шрифты для превью — в репозитории (assets/fonts, лицензия OFL), а не в системе */
const FONT_DIR = resolve(process.cwd(), 'assets', 'fonts');
const FONT_FILE = /\.(otf|ttf)$/i;

/**
 * SVG → PNG через resvg (Rust, без браузера и native-зависимостей вроде cairo).
 * Шрифты берутся только из assets/fonts: результат одинаков на ноутбуке и в Docker
 * (в alpine-образе системных шрифтов нет вовсе). Нет папки — системные шрифты как запас.
 */
@Injectable()
export class ResvgOgRenderer {
	private readonly logger = new Logger(ResvgOgRenderer.name);
	private readonly fontFiles: string[];

	public constructor() {
		this.fontFiles = existsSync(FONT_DIR)
			? readdirSync(FONT_DIR)
					.filter((file) => FONT_FILE.test(file))
					.map((file) => join(FONT_DIR, file))
			: [];
		if (this.fontFiles.length === 0) {
			this.logger.warn(
				`Шрифты для превью не найдены в ${FONT_DIR}: текст будет системным шрифтом`,
			);
		}
	}

	public render(svg: string): Buffer {
		const resvg = new Resvg(svg, {
			fitTo: { mode: 'width', value: OG_WIDTH },
			font: {
				fontFiles: this.fontFiles,
				loadSystemFonts: this.fontFiles.length === 0,
				defaultFontFamily: 'Inter',
			},
		});
		return resvg.render().asPng();
	}
}
