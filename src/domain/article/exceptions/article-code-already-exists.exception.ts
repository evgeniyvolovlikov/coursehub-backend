import { ConflictDomainError } from '@domain/shared/domain-exception';

// Код статьи уникален: по нему статья сверяется с силлабусом и находится в боковой панели
export class ArticleCodeAlreadyExistsException extends ConflictDomainError {
	public constructor(code: string) {
		super(`Статья с кодом ${code} уже существует.`);
	}
}
