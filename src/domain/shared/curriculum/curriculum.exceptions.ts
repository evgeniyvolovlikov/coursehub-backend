import { ValidationDomainError } from '../domain-exception';

/** Диапазоны модулей противоречат силлабусу: пересечение, дыра, неверный порядок (400) */
export class InvalidModuleRangesException extends ValidationDomainError {
	public constructor(problems: readonly string[]) {
		super('Диапазоны уроков модулей некорректны.', problems);
	}
}

/**
 * Урок не попадает ни в один модуль (400). Модуль вычисляется только по номеру урока,
 * поэтому сохранить такой урок нельзя: он выпал бы из боковой панели и агрегации.
 */
export class LessonOutsideModulesException extends ValidationDomainError {
	public constructor(lessonNumber: number) {
		super(
			`Урок ${lessonNumber} не входит ни в один модуль. ` +
				'Проверьте номер урока или расширьте диапазон последнего модуля.',
		);
	}
}

/**
 * Клиент прислал sectionId, который не совпадает с модулем, вычисленным по номеру урока (400).
 * Поле оставлено в DTO ради обратной совместимости, но выбрать модуль вручную нельзя.
 */
export class LessonModuleMismatchException extends ValidationDomainError {
	public constructor(lessonNumber: number, expectedModuleNumber: string) {
		super(
			`Урок ${lessonNumber} по силлабусу относится к модулю ${expectedModuleNumber}. ` +
				'Модуль определяется номером урока автоматически — не передавайте sectionId.',
		);
	}
}
