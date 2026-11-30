import { ForbiddenDomainError } from '@domain/shared/domain-exception';

export class AccessDeniedException extends ForbiddenDomainError {
	public constructor() {
		super('Нет прав на выполнение этой операции.');
	}
}
