import {
	ConflictDomainError,
	ForbiddenDomainError,
	NotFoundDomainError,
	ValidationDomainError,
} from '@domain/shared/domain-exception';

import { SUPPORT_RULE } from '../utils/support-policy';

export class SupportTicketInvalidException extends ValidationDomainError {
	public constructor(problems: string[]) {
		super('Проверьте тему и текст обращения.', problems);
	}
}

export class SupportTooManyOpenTicketsException extends ConflictDomainError {
	public constructor() {
		super(
			`У вас уже ${SUPPORT_RULE.MAX_OPEN_PER_USER} обращения без ответа. ` +
				'Мы ответим на них — тогда можно будет написать новое.',
		);
	}
}

export class SupportTicketNotFoundException extends NotFoundDomainError {
	public constructor(id: string) {
		super(`Обращение "${id}" не найдено.`);
	}
}

export class SupportTicketClosedException extends ConflictDomainError {
	public constructor() {
		super('Обращение закрыто: ответить на него нельзя.');
	}
}

export class SupportForbiddenException extends ForbiddenDomainError {
	public constructor() {
		super('Обращения разбирает только администратор.');
	}
}
