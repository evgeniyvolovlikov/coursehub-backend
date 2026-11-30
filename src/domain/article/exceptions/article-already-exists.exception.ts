import { ConflictDomainError } from '@domain/shared/domain-exception';

export class ArticleAlreadyExistsException extends ConflictDomainError {
	public constructor(slug: string) {
		super(`Статья со слагом "${slug}" уже существует.`);
	}
}
