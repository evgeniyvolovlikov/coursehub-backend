import type {
	OgCertificateSource,
	OgCourseSource,
	OgLessonSource,
} from '../entities/og.entity';
import type { IOgRepository } from '../repositories/og.repository.interface';

export class InMemoryOgRepository implements IOgRepository {
	public readonly courses = new Map<string, OgCourseSource>();
	public readonly lessons = new Map<string, OgLessonSource>();
	public readonly certificates = new Map<string, OgCertificateSource>();

	public async findCourse(slug: string): Promise<OgCourseSource | null> {
		return this.courses.get(slug) ?? null;
	}

	public async findLesson(lessonId: string): Promise<OgLessonSource | null> {
		return this.lessons.get(lessonId) ?? null;
	}

	public async findCertificate(code: string): Promise<OgCertificateSource | null> {
		return this.certificates.get(code) ?? null;
	}
}
