import { AuthProvider, Role } from '@prisma/client';

import { InvalidEnumException } from '../exceptions/invalid-enum.exception';

export function parseAuthProvider(value: unknown): AuthProvider {
	if (Object.values(AuthProvider).includes(value as AuthProvider)) {
		return value as AuthProvider;
	}
	throw new InvalidEnumException(
		`Критическая ошибка данных: Неизвестный провайдер авторизации '${value}'`,
	);
}

export function parseUserRole(value: unknown): Role {
	if (Object.values(Role).includes(value as Role)) {
		return value as Role;
	}
	throw new InvalidEnumException(
		`Критическая ошибка данных: Неизвестная роль пользователя '${value}'`,
	);
}
