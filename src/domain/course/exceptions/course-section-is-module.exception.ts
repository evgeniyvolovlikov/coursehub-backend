import { formatModuleNumber } from '@domain/shared/curriculum';
import { ConflictDomainError } from '@domain/shared/domain-exception';

/**
 * Секцию-модуль нельзя удалить напрямую: её уроки выпали бы из модулей, а в диапазонах
 * появилась бы дыра. Сначала модуль убирают из диапазонов (PUT module-ranges).
 */
export class CourseSectionIsModuleException extends ConflictDomainError {
	public constructor(
		title: string,
		orderIndex: number,
		lessonFrom: number,
		lessonTo: number,
	) {
		super(
			`Секция «${title}» — модуль ${formatModuleNumber(orderIndex)} (уроки ${lessonFrom}–${lessonTo}). ` +
				'Сначала переназначьте её уроки другим модулям через диапазоны модулей.',
		);
	}
}
