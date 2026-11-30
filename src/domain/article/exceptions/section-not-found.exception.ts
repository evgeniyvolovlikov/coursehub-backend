import { NotFoundDomainError } from '@domain/shared/domain-exception';

export class SectionNotFoundException extends NotFoundDomainError {
	public constructor(id: string) {
		super(`Секция с ID "${id}" не найдена.`);
	}
}
