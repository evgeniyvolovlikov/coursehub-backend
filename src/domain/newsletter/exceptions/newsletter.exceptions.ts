import {
	ForbiddenDomainError,
	InternalDomainError,
	NotFoundDomainError,
	ValidationDomainError,
} from '@domain/shared/domain-exception';

export class NewsletterInvalidEmailException extends ValidationDomainError {
	public constructor() {
		super('Укажите корректный адрес электронной почты.', [
			'email: некорректный адрес электронной почты',
		]);
	}
}

export class NewsletterTestRecipientMissingException extends ValidationDomainError {
	public constructor() {
		super('Тестовое письмо некуда отправить: задайте SUPPORT_EMAIL на сервере.');
	}
}

/** Неизвестная, устаревшая и подделанная ссылка — одна и та же ошибка */
export class NewsletterLinkInvalidException extends ValidationDomainError {
	public constructor() {
		super('Ссылка недействительна или устарела. Подпишитесь ещё раз.');
	}
}

export class NewsletterDeliveryFailedException extends InternalDomainError {
	public constructor() {
		super('Не удалось отправить письмо. Попробуйте позже.');
	}
}

export class NewsletterForbiddenException extends ForbiddenDomainError {
	public constructor() {
		super('Рассылкой управляет только администратор.');
	}
}

export class NewsletterCampaignNotFoundException extends NotFoundDomainError {
	public constructor(id: string) {
		super(`Выпуск рассылки "${id}" не найден.`);
	}
}

export class NewsletterNoRecipientsException extends ValidationDomainError {
	public constructor() {
		super('Нет подтверждённых подписчиков — отправлять некому.');
	}
}

/** Возобновить можно только выпуск, остановленный из-за ошибок отправки */
export class NewsletterCampaignNotResumableException extends ValidationDomainError {
	public constructor() {
		super('Продолжить можно только выпуск, остановленный из-за ошибок.');
	}
}

export class NewsletterDraftInvalidException extends ValidationDomainError {
	public constructor(details: readonly string[]) {
		super('Проверьте тему и текст выпуска.', details);
	}
}

/** SMTP не настроен: выпуск не запускаем, чтобы он не «отправился» в никуда */
export class NewsletterDeliveryNotConfiguredException extends ValidationDomainError {
	public constructor() {
		super('Почта на сервере не настроена (SMTP_HOST): выпуск не отправить.');
	}
}
