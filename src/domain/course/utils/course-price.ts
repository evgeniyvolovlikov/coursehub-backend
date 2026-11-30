import { ValidationDomainError } from '@domain/shared/domain-exception';

export const MAX_COURSE_PRICE_MINOR = 100_000_000;

export class InvalidCoursePriceException extends ValidationDomainError {
	public constructor() {
		super('Цена курса должна быть целым числом копеек от 0 до 100 000 000.');
	}
}

/** undefined — поле не передано; остальные значения проверяем на уровне домена. */
export function assertCoursePrice(value: unknown): void {
	if (value === undefined) return;
	if (
		typeof value !== 'number' ||
		!Number.isInteger(value) ||
		value < 0 ||
		value > MAX_COURSE_PRICE_MINOR
	) {
		throw new InvalidCoursePriceException();
	}
}
