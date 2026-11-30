import type { SitemapEntry } from '../entities/seo.entity';

/**
 * Что закрыто от индексации: личное и служебное. Сертификаты не закрываем —
 * у страницы есть noindex, а закрытую в robots страницу поисковик не прочитает
 * и может показать её адрес без описания.
 */
export const ROBOTS_DISALLOW: readonly string[] = [
	'/account',
	'/auth/',
	'/courses/create',
	'/courses/*/edit',
	'/articles/',
	'/newsletter/',
];

const escapeXml = (value: string): string =>
	value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');

const joinUrl = (siteUrl: string, path: string): string => {
	const base = siteUrl.replace(/\/+$/, '');
	const clean = path.replace(/\/+$/, '');
	return clean ? `${base}${clean.startsWith('/') ? clean : `/${clean}`}` : `${base}/`;
};

/** sitemap.xml по протоколу sitemaps.org; lastmod — дата YYYY-MM-DD */
export function buildSitemapXml(siteUrl: string, entries: readonly SitemapEntry[]): string {
	const urls = entries.map((entry) => {
		const lastmod = entry.lastModified
			? `<lastmod>${entry.lastModified.toISOString().slice(0, 10)}</lastmod>`
			: '';
		return `<url><loc>${escapeXml(joinUrl(siteUrl, entry.path))}</loc>${lastmod}</url>`;
	});
	return [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
		...urls,
		'</urlset>',
		'',
	].join('\n');
}

export function buildRobotsTxt(siteUrl: string): string {
	return [
		'User-agent: *',
		'Allow: /',
		...ROBOTS_DISALLOW.map((path) => `Disallow: ${path}`),
		'',
		`Sitemap: ${joinUrl(siteUrl, '/sitemap.xml')}`,
		'',
	].join('\n');
}
