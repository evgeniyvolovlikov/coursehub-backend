import type { ProfileEntity } from '../entities/profile.entity';

type ProfileReadonlyFields = 'id' | 'createdAt' | 'updatedAt' | 'accounts' | 'role';
export type ProfileCreateInput = Omit<ProfileEntity, ProfileReadonlyFields>;
export type ProfileUpdateInput = Partial<Omit<ProfileEntity, ProfileReadonlyFields | 'userId'>>;

// Токен перенесён в @domain/shared/repository-tokens
export interface IProfileRepository {
	findByUserId(userId: string): Promise<ProfileEntity | null>;
	findByUsername(username: string): Promise<ProfileEntity | null>;
	create(data: ProfileCreateInput): Promise<ProfileEntity>;
	update(userId: string, data: ProfileUpdateInput): Promise<ProfileEntity>;
}
