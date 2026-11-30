import {
	ForbiddenDomainError,
	InternalDomainError,
	NotFoundDomainError,
} from '@domain/shared/domain-exception';

import type { CertificateBlockReason } from '../entities/certificate.entity';

export class CertificateCourseNotFoundException extends NotFoundDomainError {
	public constructor(slug: string) {
		super(`Курс "${slug}" не найден.`);
	}
}

/** Неизвестный и некорректный код — один и тот же 404: перебором ничего не узнать */
export class CertificateNotFoundException extends NotFoundDomainError {
	public constructor(code: string) {
		super(`Сертификат "${code}" не найден.`);
	}
}

/** Админ (автор курса) сертификат не получает; студент — после всех уроков курса */
export class CertificateNotAllowedException extends ForbiddenDomainError {
	public constructor(reason: CertificateBlockReason, completed = 0, total = 0) {
		super(
			reason === 'ADMIN'
				? 'Администратор не получает сертификат о прохождении курса.'
				: `Сертификат выдаётся после всех уроков курса (пройдено ${completed} из ${total}).`,
		);
	}
}

/** Все попытки подобрать свободный код совпали с занятыми — практически невозможно */
export class CertificateCodeExhaustedException extends InternalDomainError {
	public constructor() {
		super('Не удалось выпустить сертификат: повторите попытку.');
	}
}
