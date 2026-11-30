import { ConflictDomainError } from '@domain/shared/domain-exception';

export class CourseSectionAlreadyExistsException extends ConflictDomainError {
	public constructor(slug: string) {
		super(`Секция со слагом "${slug}" уже существует в этом курсе.`);
	}
}
