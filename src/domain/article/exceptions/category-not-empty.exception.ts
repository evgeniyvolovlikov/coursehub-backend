import { ConflictDomainError } from '@domain/shared/domain-exception';

// Явная бизнес-ошибка вместо безликого P2003 «Операция невозможна из-за связанных данных»
export class CategoryNotEmptyException extends ConflictDomainError {
	public constructor(id: string, articlesCount: number) {
		super(
			`Категория "${id}" содержит статей: ${articlesCount}. Перенесите или удалите их перед удалением.`,
		);
	}
}
