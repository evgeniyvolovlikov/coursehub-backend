import {
	ForbiddenDomainError,
	NotFoundDomainError,
	ValidationDomainError,
} from '@domain/shared/domain-exception';

export class ReviewCourseNotFoundException extends NotFoundDomainError {
	public constructor(slug: string) {
		super(`Курс "${slug}" не найден.`);
	}
}

export class ReviewNotFoundException extends NotFoundDomainError {
	public constructor(id: string) {
		super(`Отзыв "${id}" не найден.`);
	}
}

export class InvalidReviewException extends ValidationDomainError {
	public constructor(problems: readonly string[]) {
		super('Некорректный отзыв.', problems);
	}
}

export class InvalidReviewCursorException extends ValidationDomainError {
	public constructor() {
		super('Некорректный курсор ленты отзывов.', [
			'Параметр cursor повреждён: загрузите отзывы с начала.',
		]);
	}
}

/** Админ (автор курса) не оценивает свой курс; студент — после части уроков */
export class ReviewNotAllowedException extends ForbiddenDomainError {
	public constructor(reason: 'ADMIN' | 'NOT_ENOUGH_PROGRESS', completed = 0, required = 0) {
		super(
			reason === 'ADMIN'
				? 'Администратор не оставляет отзывы о курсе.'
				: `Отзыв можно оставить после ${required} просмотренных уроков (сейчас ${completed}).`,
		);
	}
}

export class ReviewActionForbiddenException extends ForbiddenDomainError {
	public constructor(action: string) {
		super(`Недостаточно прав, чтобы ${action} этот отзыв.`);
	}
}
