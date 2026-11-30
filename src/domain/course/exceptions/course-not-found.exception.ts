import { NotFoundDomainError } from '@domain/shared/domain-exception';

export class CourseNotFoundException extends NotFoundDomainError {
	public constructor(identifier: string) {
		super(`Курс "${identifier}" не найден.`);
	}
}
