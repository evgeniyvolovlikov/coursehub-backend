import { NotFoundDomainError } from '@domain/shared/domain-exception';

export class ProfileNotFoundException extends NotFoundDomainError {
	public constructor(identifier: string) {
		super(`Профиль для "${identifier}" не найден.`);
	}
}
