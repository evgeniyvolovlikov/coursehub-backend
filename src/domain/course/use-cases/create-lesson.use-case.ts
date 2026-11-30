import type { LessonEntity } from '../entities/course.entity';
import { CourseNotFoundException } from '../exceptions/course-not-found.exception';
import { LessonNumberTakenException } from '../exceptions/lesson-number-taken.exception';
import type { ICourseRepository } from '../repositories/course.repository.interface';
import { decideLessonModule } from '../utils/lesson-module.policy';
import { sanitizeLessonBlock } from '../utils/lesson-sanitizer.util';

export class CreateLessonUseCase {
	public constructor(private readonly courseRepository: ICourseRepository) {}

	public async execute(
		courseId: string,
		data: Omit<LessonEntity, 'id' | 'courseId' | 'createdAt' | 'updatedAt'>,
	): Promise<LessonEntity> {
		const course = await this.courseRepository.findCourseById(courseId);
		if (!course) {
			throw new CourseNotFoundException(courseId);
		}

		// Предпроверка даёт понятную 409; гонку закрывает уникальный индекс (репозиторий → та же ошибка)
		const taken = await this.courseRepository.findLessonIdByNumber(
			courseId,
			data.sequenceOrder,
		);
		if (taken) {
			throw new LessonNumberTakenException(data.sequenceOrder);
		}

		const decision = decideLessonModule({
			lessonNumber: data.sequenceOrder,
			requestedSectionId: data.sectionId,
			modules: await this.courseRepository.findModuleRanges(courseId),
		});

		return this.courseRepository.createLesson({
			...data,
			sectionId: decision.sectionId,
			block: sanitizeLessonBlock(data.block),
			courseId,
		});
	}
}
