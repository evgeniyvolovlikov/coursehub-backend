import { NotFoundDomainError } from '@domain/shared/domain-exception';

export class CategoryNotFoundException extends NotFoundDomainError {
	public constructor(id: string) {
		super(`Категория с ID "${id}" не найдена.`);
	}
}
