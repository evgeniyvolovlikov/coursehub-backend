import { ConflictDomainError } from '@domain/shared/domain-exception';

export class SectionAlreadyExistsException extends ConflictDomainError {
	public constructor(title: string) {
		super(`Секция с названием "${title}" уже существует.`);
	}
}
