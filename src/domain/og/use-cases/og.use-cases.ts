import type { OgCard } from '../entities/og.entity';
import { OgTargetNotFoundException } from '../exceptions/og.exceptions';
import type { IOgRepository } from '../repositories/og.repository.interface';
import { certificateCard, courseCard, lessonCard } from '../utils/og-text';

/**
 * Превью публичны: краулеры соцсетей приходят без входа. Поэтому показываем только то,
 * что и так видно гостю: опубликованный курс, название урока опубликованного курса
 * (оно есть в программе), сертификат по коду (страница проверки открыта всем).
 */

export class GetCourseOgCardUseCase {
	public constructor(private readonly repository: IOgRepository) {}

	public async execute(slug: string): Promise<OgCard> {
		const course = await this.repository.findCourse(slug);
		if (!course?.isPublished) throw new OgTargetNotFoundException('курса', slug);
		return courseCard(course);
	}
}

export class GetLessonOgCardUseCase {
	public constructor(private readonly repository: IOgRepository) {}

	public async execute(lessonId: string): Promise<OgCard> {
		const lesson = await this.repository.findLesson(lessonId);
		if (!lesson?.isCoursePublished) throw new OgTargetNotFoundException('урока', lessonId);
		return lessonCard(lesson);
	}
}

export class GetCertificateOgCardUseCase {
	public constructor(private readonly repository: IOgRepository) {}

	/** code — уже нормализованный (XXXX-XXXX-XXXX): app-слой не пускает мусор в БД */
	public async execute(code: string): Promise<OgCard> {
		const certificate = await this.repository.findCertificate(code);
		if (!certificate) throw new OgTargetNotFoundException('сертификата', code);
		return certificateCard(certificate);
	}
}
