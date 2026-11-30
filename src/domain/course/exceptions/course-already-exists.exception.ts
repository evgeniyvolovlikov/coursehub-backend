import { ConflictDomainError } from '@domain/shared/domain-exception';

export class CourseAlreadyExistsException extends ConflictDomainError {
	public constructor(slug: string) {
		super(`Курс со слагом "${slug}" уже существует.`);
	}
}
