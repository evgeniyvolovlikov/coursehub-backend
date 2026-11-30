import { ValidationDomainError } from '@domain/shared/domain-exception';

export class InvalidArticleCodeException extends ValidationDomainError {
	public constructor(reason: string) {
		super(`Некорректный код статьи: ${reason}`);
	}
}
