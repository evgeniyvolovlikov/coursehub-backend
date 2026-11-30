import { ForbiddenDomainError } from '@domain/shared/domain-exception';

// Защита от случайной потери доступа: админ не может понизить сам себя
export class CannotChangeOwnRoleException extends ForbiddenDomainError {
	public constructor() {
		super('Нельзя изменить собственную роль.');
	}
}
