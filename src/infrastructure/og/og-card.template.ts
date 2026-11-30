import type { OgCard } from '@domain/og/entities/og.entity';

/**
 * SVG карточки превью 1200×630 (рекомендуемый размер Open Graph). Чистая функция:
 * рендерер (resvg) превращает её в PNG. Шрифт — Inter из assets/fonts: SVG-текст
 * не переносится сам, поэтому строки режем заранее по оценке ширины символа.
 *
 * Палитра фиксированная (тёмное индиго): превью живёт в чужих лентах, светлых и тёмных,
 * и не зависит от темы сайта. Контраст: белый на #1e1b4b — 15:1, #c7d2fe — 11:1.
 */

/** Версия шаблона входит в ETag: поменяли вёрстку — кэш соцсетей и браузеров обновится */
export const OG_TEMPLATE_VERSION = 1;

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

const PADDING_X = 80;
const CONTENT_WIDTH = OG_WIDTH - PADDING_X * 2;
const FONT = 'Inter';

const COLOR = {
	from: '#1e1b4b',
	to: '#312e81',
	ring: '#6366f1',
	brand: '#ffffff',
	eyebrow: '#a5b4fc',
	title: '#ffffff',
	subtitle: '#c7d2fe',
	pillFill: '#ffffff',
	pillText: '#e0e7ff',
	host: '#a5b4fc',
} as const;

/** Средняя ширина символа Inter в долях кегля (кириллица чуть шире латиницы) */
const CHAR_WIDTH = { bold: 0.6, semibold: 0.58, regular: 0.55 } as const;

export function escapeXml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');
}

/** Оценка ширины строки в px — без замеров шрифта */
export function textWidth(text: string, fontSize: number, charWidth: number): number {
	return [...text].length * fontSize * charWidth;
}

/** Многоточие в конце строки: если не влезает — отрезаем по границе слова */
function withEllipsis(line: string, maxChars: number): string {
	const chars = [...line];
	if (chars.length + 1 <= maxChars) return `${line}…`;
	const cut = chars.slice(0, Math.max(1, maxChars - 1)).join('');
	const space = cut.lastIndexOf(' ');
	const head = space > 0 ? cut.slice(0, space) : cut;
	return `${head.replace(/[\s,.;:—-]+$/, '')}…`;
}

/**
 * Жадный перенос по словам в maxLines строк; не влезло — многоточие в последней.
 * Слово длиннее строки режется по символам.
 */
export function wrapText(
	text: string,
	maxWidth: number,
	fontSize: number,
	charWidth: number,
	maxLines: number,
): string[] {
	const maxChars = Math.max(1, Math.floor(maxWidth / (fontSize * charWidth)));
	const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
	const lines: string[] = [];
	let current = '';
	let overflow = false;

	const push = (line: string): boolean => {
		if (lines.length === maxLines) {
			overflow = true;
			return false;
		}
		lines.push(line);
		return true;
	};

	for (const word of words) {
		let rest = word;
		while ([...rest].length > maxChars) {
			if (current && !push(current)) break;
			current = '';
			const chars = [...rest];
			if (!push(chars.slice(0, maxChars).join(''))) break;
			rest = chars.slice(maxChars).join('');
		}
		if (overflow) break;
		const candidate = current ? `${current} ${rest}` : rest;
		if ([...candidate].length <= maxChars) {
			current = candidate;
		} else {
			if (!push(current)) break;
			current = rest;
		}
	}
	if (!overflow && current) push(current);

	if (overflow && lines.length > 0) {
		lines[lines.length - 1] = withEllipsis(lines[lines.length - 1] ?? '', maxChars);
	}
	return lines;
}

interface TitleLayout {
	size: number;
	lines: string[];
}

/** Короткий заголовок — крупно; длинный — мельче, до трёх строк */
function layoutTitle(title: string, kind: OgCard['kind']): TitleLayout {
	const sizes = kind === 'CERTIFICATE' ? [76, 64, 54] : [68, 58, 50];
	for (const size of sizes) {
		const lines = wrapText(title, CONTENT_WIDTH, size, CHAR_WIDTH.bold, 3);
		const fits = lines.length <= 2 && !lines.some((line) => line.endsWith('…'));
		if (fits) return { size, lines };
	}
	const size = sizes[sizes.length - 1] ?? 50;
	return { size, lines: wrapText(title, CONTENT_WIDTH, size, CHAR_WIDTH.bold, 3) };
}

function textLines(
	lines: readonly string[],
	x: number,
	y: number,
	lineHeight: number,
	attrs: string,
): string {
	return lines
		.map(
			(line, index) =>
				`<text x="${x}" y="${y + index * lineHeight}" ${attrs}>${escapeXml(line)}</text>`,
		)
		.join('');
}

function pills(meta: readonly string[], y: number, maxX: number): string {
	const fontSize = 24;
	const height = 48;
	const gap = 16;
	let x = PADDING_X;
	const parts: string[] = [];
	for (const item of meta.slice(0, 3)) {
		const width = Math.ceil(textWidth(item, fontSize, CHAR_WIDTH.semibold)) + 40;
		if (x + width > maxX) break;
		parts.push(
			`<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="24" fill="${COLOR.pillFill}" fill-opacity="0.1" stroke="${COLOR.pillFill}" stroke-opacity="0.22"/>`,
			`<text x="${x + width / 2}" y="${y + 32}" text-anchor="middle" font-family="${FONT}" font-weight="600" font-size="${fontSize}" fill="${COLOR.pillText}">${escapeXml(item)}</text>`,
		);
		x += width + gap;
	}
	return parts.join('');
}

/** Знак сертификата: розетка с галочкой в правом нижнем углу, напротив фактов */
function seal(): string {
	const cx = 1040;
	const cy = 530;
	const points = Array.from({ length: 32 }, (_, i) => {
		const angle = (Math.PI * i) / 16 - Math.PI / 2;
		const radius = i % 2 === 0 ? 64 : 56;
		return `${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`;
	}).join(' ');
	return [
		`<polygon points="${points}" fill="${COLOR.ring}"/>`,
		`<circle cx="${cx}" cy="${cy}" r="44" fill="none" stroke="#ffffff" stroke-opacity="0.6" stroke-width="2"/>`,
		`<path d="M${cx - 18} ${cy + 1} L${cx - 5} ${cy + 14} L${cx + 20} ${cy - 13}" fill="none" stroke="#ffffff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`,
	].join('');
}

export interface OgTemplateOptions {
	/** Хост сайта внизу справа: example.com; null — не печатать */
	siteHost: string | null;
	/** Название бренда в шапке */
	brand: string;
}

export function renderOgSvg(card: OgCard, options: OgTemplateOptions): string {
	const isCertificate = card.kind === 'CERTIFICATE';
	const eyebrow = wrapText(card.eyebrow, CONTENT_WIDTH, 28, CHAR_WIDTH.semibold, 1);
	const title = layoutTitle(card.title, card.kind);
	const titleLineHeight = Math.round(title.size * 1.15);
	const titleTop = 250 + title.size * 0.35;
	const subtitleTop = titleTop + (title.lines.length - 1) * titleLineHeight + 70;
	const subtitleLines = card.subtitle
		? wrapText(
				card.subtitle,
				CONTENT_WIDTH,
				30,
				CHAR_WIDTH.regular,
				title.lines.length > 2 ? 1 : 2,
			)
		: [];

	return [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}" viewBox="0 0 ${OG_WIDTH} ${OG_HEIGHT}">`,
		'<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">',
		`<stop offset="0" stop-color="${COLOR.from}"/><stop offset="1" stop-color="${COLOR.to}"/>`,
		'</linearGradient></defs>',
		`<rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#bg)"/>`,
		`<circle cx="1110" cy="640" r="300" fill="none" stroke="${COLOR.ring}" stroke-opacity="0.35" stroke-width="2"/>`,
		`<circle cx="1110" cy="640" r="210" fill="none" stroke="${COLOR.ring}" stroke-opacity="0.22" stroke-width="2"/>`,
		isCertificate ? seal() : '',
		`<text x="${PADDING_X}" y="112" font-family="${FONT}" font-weight="700" font-size="32" letter-spacing="1" fill="${COLOR.brand}">${escapeXml(options.brand)}</text>`,
		textLines(
			eyebrow,
			PADDING_X,
			190,
			36,
			`font-family="${FONT}" font-weight="600" font-size="28" fill="${COLOR.eyebrow}"`,
		),
		textLines(
			title.lines,
			PADDING_X,
			titleTop,
			titleLineHeight,
			`font-family="${FONT}" font-weight="700" font-size="${title.size}" fill="${COLOR.title}"`,
		),
		textLines(
			subtitleLines,
			PADDING_X,
			subtitleTop,
			40,
			`font-family="${FONT}" font-weight="400" font-size="30" fill="${COLOR.subtitle}"`,
		),
		// У сертификата справа внизу знак — факты не должны на него наезжать
		pills(card.meta, 518, isCertificate ? 940 : OG_WIDTH - PADDING_X),
		options.siteHost
			? `<text x="${OG_WIDTH - PADDING_X}" y="110" text-anchor="end" font-family="${FONT}" font-weight="600" font-size="24" fill="${COLOR.host}">${escapeXml(options.siteHost)}</text>`
			: '',
		'</svg>',
	].join('');
}
