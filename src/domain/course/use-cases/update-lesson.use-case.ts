import type { LessonEntity } from '../entities/course.entity';
import { LessonNotFoundException } from '../exceptions/lesson-not-found.exception';
import { LessonNumberTakenException } from '../exceptions/lesson-number-taken.exception';
import type { ICourseRepository } from '../repositories/course.repository.interface';
import { decideLessonModule } from '../utils/lesson-module.policy';
import { sanitizeLessonBlock } from '../utils/lesson-sanitizer.util';

export class UpdateLessonUseCase {
	public constructor(private readonly courseRepository: ICourseRepository) {}

	public async execute(
		id: string,
		data: Partial<Omit<LessonEntity, 'id' | 'courseId' | 'createdAt' | 'updatedAt'>>,
	): Promise<LessonEntity> {
		const lesson = await this.courseRepository.findLessonById(id);
		if (!lesson) {
			throw new LessonNotFoundException(id);
		}

		const lessonNumber = data.sequenceOrder ?? lesson.sequenceOrder;
		if (lessonNumber !== lesson.sequenceOrder) {
			const takenBy = await this.courseRepository.findLessonIdByNumber(
				lesson.courseId,
				lessonNumber,
			);
			if (takenBy && takenBy !== id) {
				throw new LessonNumberTakenException(lessonNumber);
			}
		}

		const decision = decideLessonModule({
			lessonNumber,
			requestedSectionId: data.sectionId,
			modules: await this.courseRepository.findModuleRanges(lesson.courseId),
		});

		// Модуль пишется при любом обновлении: смена номера переносит урок в другой модуль,
		// а заодно исправляется рассинхрон, оставшийся от прежнего ручного выбора.
		// Курс без диапазонов — урок без модуля, пока диапазоны не заданы
		const updatePayload = { ...data, sectionId: decision.sectionId };

		if (updatePayload.block !== undefined) {
			updatePayload.block = sanitizeLessonBlock(updatePayload.block);
		}

		return this.courseRepository.updateLesson(id, updatePayload);
	}
}
