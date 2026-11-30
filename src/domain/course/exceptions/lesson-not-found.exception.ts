import { NotFoundDomainError } from '@domain/shared/domain-exception';

export class LessonNotFoundException extends NotFoundDomainError {
	public constructor(id: string) {
		super(`Урок с ID "${id}" не найден.`);
	}
}
