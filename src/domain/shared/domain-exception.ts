/**
 * Доменная ошибка описывает ЧТО случилось (kind), а не КАК отдать это по HTTP.
 * Маппинг kind → HTTP-статус живёт в app-слое (DomainExceptionFilter), поэтому
 * domain больше не зависит от @nestjs/common (раньше каждая ошибка импортировала HttpStatus).
 */
export type DomainErrorKind =
	'NOT_FOUND' | 'CONFLICT' | 'FORBIDDEN' | 'UNAUTHENTICATED' | 'VALIDATION' | 'INTERNAL';

export abstract class DomainException extends Error {
	public abstract readonly kind: DomainErrorKind;

	public constructor(message: string) {
		super(message);
		this.name = new.target.name;
		Object.setPrototypeOf(this, new.target.prototype);
	}
}

// Базовые классы по категориям: конкретные ошибки задают только текст (DRY)
export abstract class NotFoundDomainError extends DomainException {
	public readonly kind = 'NOT_FOUND' as const;
}

export abstract class ConflictDomainError extends DomainException {
	public readonly kind = 'CONFLICT' as const;
}

export abstract class ForbiddenDomainError extends DomainException {
	public readonly kind = 'FORBIDDEN' as const;
}

export abstract class UnauthenticatedDomainError extends DomainException {
	public readonly kind = 'UNAUTHENTICATED' as const;
}

/**
 * Нарушение бизнес-правила во входных данных (400), которое не выразить декоратором
 * class-validator: правило зависит от состояния БД (диапазоны модулей, модуль урока).
 * details — список всех нарушений: фильтр отдаёт его в `message` массивом, в том же
 * формате, что и ValidationPipe, поэтому фронт обрабатывает оба случая одинаково.
 */
export abstract class ValidationDomainError extends DomainException {
	public readonly kind = 'VALIDATION' as const;
	public readonly details: readonly string[];

	public constructor(message: string, details: readonly string[] = []) {
		super(message);
		this.details = details;
	}
}

export abstract class InternalDomainError extends DomainException {
	public readonly kind = 'INTERNAL' as const;
}

export class AuthenticationRequiredException extends UnauthenticatedDomainError {
	public constructor() {
		super('Требуется аутентификация.');
	}
}
