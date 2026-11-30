import { ForbiddenDomainError, NotFoundDomainError } from '@domain/shared/domain-exception';

export class PlaybackLessonNotFoundException extends NotFoundDomainError {
	public constructor(lessonId: string) {
		super(`Урок "${lessonId}" не найден.`);
	}
}

export class PlaybackCourseNotFoundException extends NotFoundDomainError {
	public constructor(slug: string) {
		super(`Курс "${slug}" не найден.`);
	}
}

/** Платный урок без доступа к курсу — та же 403, что и при открытии урока */
export class PlaybackAccessDeniedException extends ForbiddenDomainError {
	public constructor() {
		super('Нет доступа к этому уроку.');
	}
}
