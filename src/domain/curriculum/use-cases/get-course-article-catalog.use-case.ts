import type { CourseArticleCatalog } from '../entities/curriculum.entity';
import type { ICurriculumRepository } from '../repositories/curriculum.repository.interface';
import { buildCourseCatalog } from '../utils/curriculum-views';
import { findVisibleCourse, loadCourseSnapshot } from './load-course-snapshot';

/** Все статьи курса с кодом, уроками и модулями — для фильтра справочника */
export class GetCourseArticleCatalogUseCase {
	public constructor(private readonly repository: ICurriculumRepository) {}

	public async execute(courseSlug: string, isAdmin: boolean): Promise<CourseArticleCatalog> {
		const course = await findVisibleCourse(this.repository, courseSlug, isAdmin);
		const snapshot = await loadCourseSnapshot(this.repository, course.id);
		return buildCourseCatalog(course, snapshot, isAdmin);
	}
}
