import type { PublishedCourse } from '../entities/seo.entity';
import type { ISeoRepository } from '../repositories/seo.repository.interface';

export class InMemorySeoRepository implements ISeoRepository {
	public readonly courses: PublishedCourse[] = [];

	public async listPublishedCourses(): Promise<PublishedCourse[]> {
		return [...this.courses];
	}
}
