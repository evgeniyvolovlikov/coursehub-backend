import { ConflictDomainError } from '@domain/shared/domain-exception';

// Бросается репозиторием при нарушении уникальности аккаунта провайдера: domain больше
// не проверяет Prisma-код 'P2002' сам (утечка инфраструктуры в бизнес-логику).
export class UserAlreadyExistsException extends ConflictDomainError {
	public constructor() {
		super('Пользователь с этим способом входа уже существует.');
	}
}
