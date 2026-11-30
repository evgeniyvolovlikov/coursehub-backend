import type { CourseListItem } from '../entities/course.entity';
import type { ICourseRepository } from '../repositories/course.repository.interface';

export class ListCoursesUseCase {
	public constructor(private readonly repository: ICourseRepository) {}

	public async published(): Promise<CourseListItem[]> {
		return this.repository.listPublishedCourses();
	}

	public async owned(userId: string): Promise<CourseListItem[]> {
		return this.repository.listOwnedCourses(userId);
	}
}
