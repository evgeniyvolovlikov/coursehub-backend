import type { CourseArticleCoverage } from '../entities/curriculum.entity';
import type { ICurriculumRepository } from '../repositories/curriculum.repository.interface';
import { buildCourseCoverage } from '../utils/curriculum-views';
import { findVisibleCourse, loadCourseSnapshot } from './load-course-snapshot';

/** Обзорная таблица силлабуса: статьи по модулям, вычисляется из связей статья ↔ урок */
export class GetCourseArticleCoverageUseCase {
	public constructor(private readonly repository: ICurriculumRepository) {}

	public async execute(courseSlug: string, isAdmin: boolean): Promise<CourseArticleCoverage> {
		const course = await findVisibleCourse(this.repository, courseSlug, isAdmin);
		const [snapshot, codedArticles] = await Promise.all([
			loadCourseSnapshot(this.repository, course.id),
			this.repository.findCodedArticles(),
		]);
		return buildCourseCoverage(course, snapshot, codedArticles, isAdmin);
	}
}
