import { NotFoundDomainError } from '@domain/shared/domain-exception';

export class ArticleNotFoundException extends NotFoundDomainError {
	public constructor(id: string) {
		super(`Статья с ID "${id}" не найдена.`);
	}
}
