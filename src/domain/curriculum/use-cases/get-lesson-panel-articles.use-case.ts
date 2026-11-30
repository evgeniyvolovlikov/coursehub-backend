import type { LessonPanelArticles } from '../entities/curriculum.entity';
import { CurriculumLessonNotFoundException } from '../exceptions/curriculum.exceptions';
import type { ICurriculumRepository } from '../repositories/curriculum.repository.interface';
import { buildLessonPanel } from '../utils/curriculum-views';
import { findVisibleCourse, loadCourseSnapshot } from './load-course-snapshot';

/** Боковая панель урока: статьи урока, а если их нет — статьи его модуля */
export class GetLessonPanelArticlesUseCase {
	public constructor(private readonly repository: ICurriculumRepository) {}

	public async execute(
		courseSlug: string,
		lessonId: string,
		isAdmin: boolean,
	): Promise<LessonPanelArticles> {
		const course = await findVisibleCourse(this.repository, courseSlug, isAdmin);
		const snapshot = await loadCourseSnapshot(this.repository, course.id);

		// Урок другого курса — тот же 404: не раскрываем, что урок существует
		const panel = buildLessonPanel(snapshot, lessonId, isAdmin);
		if (!panel) {
			throw new CurriculumLessonNotFoundException(lessonId);
		}
		return panel;
	}
}
