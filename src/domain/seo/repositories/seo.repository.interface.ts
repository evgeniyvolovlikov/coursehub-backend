import type { PublishedCourse } from '../entities/seo.entity';

export interface ISeoRepository {
	listPublishedCourses(): Promise<PublishedCourse[]>;
}
