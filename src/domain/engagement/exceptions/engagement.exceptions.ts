import {
	ConflictDomainError,
	ForbiddenDomainError,
	NotFoundDomainError,
	ValidationDomainError,
} from '@domain/shared/domain-exception';

export class InvalidCommentBodyException extends ValidationDomainError {
	public constructor(problems: readonly string[]) {
		super('Некорректный текст комментария.', problems);
	}
}

export class CommentNotFoundException extends NotFoundDomainError {
	public constructor(commentId: string) {
		super(`Комментарий "${commentId}" не найден.`);
	}
}

/** Ответить можно только на опубликованный комментарий */
export class CommentNotReplyableException extends ConflictDomainError {
	public constructor() {
		super('Нельзя ответить на удалённый или скрытый комментарий.');
	}
}

export class CommentActionForbiddenException extends ForbiddenDomainError {
	public constructor(action: string) {
		super(`Недостаточно прав, чтобы ${action} этот комментарий.`);
	}
}

/** Урок неопубликованного курса или черновик статьи для не-админа — тот же 404 */
export class EngagementTargetNotFoundException extends NotFoundDomainError {
	public constructor(target: 'LESSON' | 'ARTICLE', id: string) {
		super(`${target === 'LESSON' ? 'Урок' : 'Статья'} "${id}" не найден(а).`);
	}
}

/** Плеер прислал меньше порога или больше длительности урока: просмотр не засчитан */
export class LessonViewNotQualifiedException extends ValidationDomainError {
	public constructor(watchedSeconds: number, requiredSeconds: number) {
		super('Просмотр не засчитан.', [
			`Просмотрено ${watchedSeconds} с, нужно не меньше ${requiredSeconds} с ` +
				'и не больше длительности урока.',
		]);
	}
}

export class InvalidCommentCursorException extends ValidationDomainError {
	public constructor() {
		super('Некорректный курсор ленты комментариев.', [
			'Параметр cursor повреждён: загрузите ленту с начала.',
		]);
	}
}

/** Лайк удалённому или скрытому комментарию */
export class CommentNotLikeableException extends ConflictDomainError {
	public constructor() {
		super('Нельзя отметить удалённый или скрытый комментарий.');
	}
}
