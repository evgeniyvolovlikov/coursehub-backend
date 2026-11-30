import { ConflictDomainError } from '@domain/shared/domain-exception';

export class UsernameAlreadyExistsException extends ConflictDomainError {
	public constructor(username: string) {
		super(`Имя пользователя "${username}" уже занято.`);
	}
}
