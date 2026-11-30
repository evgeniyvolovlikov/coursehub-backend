import { ConflictDomainError } from '@domain/shared/domain-exception';

export class CategoryAlreadyExistsException extends ConflictDomainError {
	public constructor(title: string) {
		super(`Категория с названием "${title}" уже существует в этой секции.`);
	}
}
