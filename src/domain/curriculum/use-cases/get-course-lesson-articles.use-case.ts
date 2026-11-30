import type { LessonArticlesIndex } from '../entities/curriculum.entity';
import type { ICurriculumRepository } from '../repositories/curriculum.repository.interface';
import { buildLessonArticlesIndex } from '../utils/curriculum-views';
import { loadCourseSnapshot } from './load-course-snapshot';

/**
 * Колонка «Статьи» для скелета курса. Видимость курса уже проверил GetCourseSkeletonUseCase,
 * поэтому вход — id курса, а не слаг.
 */
export class GetCourseLessonArticlesUseCase {
	public constructor(private readonly repository: ICurriculumRepository) {}

	public async execute(courseId: string, isAdmin: boolean): Promise<LessonArticlesIndex> {
		const snapshot = await loadCourseSnapshot(this.repository, courseId);
		return buildLessonArticlesIndex(snapshot, isAdmin);
	}
}
