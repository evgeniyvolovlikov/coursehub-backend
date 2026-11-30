import { NotFoundDomainError } from '@domain/shared/domain-exception';

export class UserNotFoundException extends NotFoundDomainError {
	public constructor(id: string) {
		super(`Пользователь с ID "${id}" не найден.`);
	}
}
