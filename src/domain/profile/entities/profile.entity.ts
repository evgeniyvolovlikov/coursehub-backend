import { OAuthAccountEntity, UserRole } from '@domain/user/entities/user.entity';

export interface ProfileEntity {
	id: string;
	userId: string;
	username: string;
	firstName: string | null;
	lastName: string | null;
	accounts: OAuthAccountEntity[];
	avatarUrl: string | null;
	bio: string | null;
	role: UserRole;
	createdAt: Date;
	updatedAt: Date;
}

export type PublicProfileEntity = Pick<
	ProfileEntity,
	'username' | 'firstName' | 'lastName' | 'avatarUrl' | 'bio' | 'createdAt'
>;
