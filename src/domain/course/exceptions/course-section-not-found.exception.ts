import { NotFoundDomainError } from '@domain/shared/domain-exception';

export class CourseSectionNotFoundException extends NotFoundDomainError {
	public constructor(id: string) {
		super(`Секция курса с ID "${id}" не найдена.`);
	}
}
