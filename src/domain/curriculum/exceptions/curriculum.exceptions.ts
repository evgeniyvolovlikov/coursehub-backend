import { NotFoundDomainError, ValidationDomainError } from '@domain/shared/domain-exception';

export class CurriculumCourseNotFoundException extends NotFoundDomainError {
	public constructor(slug: string) {
		super(`Курс "${slug}" не найден.`);
	}
}

export class CurriculumLessonNotFoundException extends NotFoundDomainError {
	public constructor(id: string) {
		super(`Урок с ID "${id}" не найден.`);
	}
}

export class CurriculumArticleNotFoundException extends NotFoundDomainError {
	public constructor(id: string) {
		super(`Статья с ID "${id}" не найдена.`);
	}
}

export class LessonsNotFoundException extends NotFoundDomainError {
	public constructor(ids: readonly string[]) {
		super(`Уроки не найдены: ${ids.join(', ')}.`);
	}
}

// Статья боковой панели принадлежит одному курсу: модули считаются по его силлабусу
export class LessonsFromDifferentCoursesException extends ValidationDomainError {
	public constructor() {
		super('Уроки статьи должны принадлежать одному курсу.');
	}
}

/** В «Плане статей» нет статей без урока: статье с кодом нужен хотя бы один урок */
export class CodedArticleRequiresLessonException extends ValidationDomainError {
	public constructor(code: string) {
		super(
			`Статья ${code} — статья боковой панели и должна быть привязана хотя бы к одному уроку. ` +
				'Чтобы отвязать её от всех уроков, сначала уберите код статьи.',
		);
	}
}
