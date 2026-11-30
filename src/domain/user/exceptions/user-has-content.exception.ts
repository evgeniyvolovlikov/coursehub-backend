import { ConflictDomainError } from '@domain/shared/domain-exception';

// Статьи защищены ON DELETE RESTRICT: проверяем заранее и отдаём понятную причину 409
export class UserHasContentException extends ConflictDomainError {
	public constructor() {
		super(
			'Нельзя удалить аккаунт, пока за ним числятся статьи. Передайте их другому автору.',
		);
	}
}
