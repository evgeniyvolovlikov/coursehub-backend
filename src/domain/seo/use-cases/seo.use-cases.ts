import type { SitemapEntry } from '../entities/seo.entity';
import type { ISeoRepository } from '../repositories/seo.repository.interface';
import { buildRobotsTxt, buildSitemapXml } from '../utils/seo-documents';

/** Курс по адресу /courses/<slug> — тот же формат, что RouteBuilder.COURSE_DETAILS фронтенда */
const coursePath = (slug: string): string => `/courses/${encodeURIComponent(slug)}`;

/**
 * Главная и опубликованные курсы. Уроки отдельных адресов не имеют (?lesson= —
 * состояние страницы курса), личные страницы и сертификаты в sitemap не входят.
 */
export class BuildSitemapUseCase {
	public constructor(private readonly repository: ISeoRepository) {}

	public async execute(siteUrl: string): Promise<string> {
		const courses = await this.repository.listPublishedCourses();
		const latest = courses.reduce<Date | null>(
			(max, course) => (!max || course.updatedAt > max ? course.updatedAt : max),
			null,
		);
		const entries: SitemapEntry[] = [
			{ path: '/', lastModified: latest },
			...courses.map((course) => ({
				path: coursePath(course.slug),
				lastModified: course.updatedAt,
			})),
		];
		return buildSitemapXml(siteUrl, entries);
	}
}

export class BuildRobotsUseCase {
	public execute(siteUrl: string): string {
		return buildRobotsTxt(siteUrl);
	}
}
