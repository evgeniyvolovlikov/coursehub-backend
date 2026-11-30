import { validateModuleRanges } from '@domain/shared/curriculum';

import type { CourseSectionEntity } from '../entities/course.entity';
import { CourseSectionAlreadyExistsException } from '../exceptions/course-section-already-exists.exception';
import { CourseSectionNotFoundException } from '../exceptions/course-section-not-found.exception';
import type { ICourseRepository } from '../repositories/course.repository.interface';

/** Название, слаг и порядок секции. Диапазон уроков меняется только через ReplaceModuleRanges */
export type CourseSectionUpdateInput = Partial<
	Pick<CourseSectionEntity, 'title' | 'slug' | 'orderIndex'>
>;

export class UpdateCourseSectionUseCase {
	public constructor(private readonly courseRepository: ICourseRepository) {}

	public async execute(
		id: string,
		data: CourseSectionUpdateInput,
	): Promise<CourseSectionEntity> {
		const section = await this.courseRepository.findSectionById(id);
		if (!section) {
			throw new CourseSectionNotFoundException(id);
		}

		if (data.slug && data.slug !== section.slug) {
			const taken = await this.courseRepository.findSectionByCourseIdAndSlug(
				section.courseId,
				data.slug,
			);
			if (taken) {
				throw new CourseSectionAlreadyExistsException(data.slug);
			}
		}

		// Номер модуля («02») = orderIndex. Перестановка модуля не должна ломать порядок:
		// модуль с меньшим номером обязан содержать более ранние уроки
		const isModule = section.lessonFrom !== null;
		if (
			isModule &&
			data.orderIndex !== undefined &&
			data.orderIndex !== section.orderIndex
		) {
			const modules = await this.courseRepository.findModuleRanges(section.courseId);
			const nextOrder = data.orderIndex;
			validateModuleRanges(
				modules.map((module) =>
					module.sectionId === id ? { ...module, orderIndex: nextOrder } : module,
				),
			);
		}

		const update: CourseSectionUpdateInput = {
			...(data.title !== undefined && { title: data.title }),
			...(data.slug !== undefined && { slug: data.slug }),
			...(data.orderIndex !== undefined && { orderIndex: data.orderIndex }),
		};

		return this.courseRepository.updateSection(id, update);
	}
}
