/** Страница для sitemap.xml: путь от корня сайта и дата последнего изменения */
export interface SitemapEntry {
	path: string;
	lastModified: Date | null;
}

/** Опубликованный курс — единственный тип страниц с собственным адресом в поиске */
export interface PublishedCourse {
	slug: string;
	updatedAt: Date;
}
