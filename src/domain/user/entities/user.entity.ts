export type UserRole = 'USER' | 'ADMIN';
export type AuthProvider = 'GOOGLE' | 'GITHUB' | 'YANDEX';

export interface OAuthAccountEntity {
	provider: AuthProvider;
	providerId: string;
}

export interface UserEntity {
	id: string;
	passwordHash?: string | null;
	role: UserRole;
	accounts?: OAuthAccountEntity[];
	createdAt: Date;
	updatedAt: Date;
}
