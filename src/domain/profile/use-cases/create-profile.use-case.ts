import type { ProfileEntity } from '../entities/profile.entity';
import type { IProfileRepository } from '../repositories/profile.repository.interface';

export interface CreateProfilePayload {
	userId: string;
	username: string;
	firstName?: string;
	lastName?: string;
	avatarUrl?: string | null;
	bio?: string;
}

export class CreateProfileUseCase {
	public constructor(private readonly profileRepository: IProfileRepository) {}

	public async execute(payload: CreateProfilePayload): Promise<ProfileEntity> {
		return this.profileRepository.create({
			userId: payload.userId,
			username: payload.username,
			firstName: payload.firstName ?? null,
			lastName: payload.lastName ?? null,
			avatarUrl: payload.avatarUrl ?? null,
			bio: payload.bio ?? null,
		});
	}
}
