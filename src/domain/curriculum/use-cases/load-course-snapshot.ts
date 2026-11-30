import type { CourseCurriculumSnapshot, CurriculumCourse } from '../entities/curriculum.entity';
import { CurriculumCourseNotFoundException } from '../exceptions/curriculum.exceptions';
import type { ICurriculumRepository } from '../repositories/curriculum.repository.interface';

/** Курс по слагу с тем же правилом видимости, что у скелета курса: черновик — только админу */
export async function findVisibleCourse(
	repository: ICurriculumRepository,
	slug: string,
	isAdmin: boolean,
): Promise<CurriculumCourse> {
	const course = await repository.findCourseBySlug(slug);
	if (!course || (!course.isPublished && !isAdmin)) {
		throw new CurriculumCourseNotFoundException(slug);
	}
	return course;
}

/** Модули, уроки и связи курса — три независимых запроса параллельно */
export async function loadCourseSnapshot(
	repository: ICurriculumRepository,
	courseId: string,
): Promise<CourseCurriculumSnapshot> {
	const [modules, lessons, links] = await Promise.all([
		repository.findModules(courseId),
		repository.findLessonsByCourse(courseId),
		repository.findLinksByCourse(courseId),
	]);
	return { modules, lessons, links };
}
