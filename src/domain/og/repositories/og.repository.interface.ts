import type {
	OgCertificateSource,
	OgCourseSource,
	OgLessonSource,
} from '../entities/og.entity';

export interface IOgRepository {
	findCourse(slug: string): Promise<OgCourseSource | null>;
	findLesson(lessonId: string): Promise<OgLessonSource | null>;
	findCertificate(code: string): Promise<OgCertificateSource | null>;
}
