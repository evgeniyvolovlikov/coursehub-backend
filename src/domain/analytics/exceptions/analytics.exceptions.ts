import { ForbiddenDomainError } from '@domain/shared/domain-exception';

export class AnalyticsForbiddenException extends ForbiddenDomainError {
	public constructor() {
		super('Аналитика доступна только администратору.');
	}
}
