import type { PublicProfileEntity } from '../entities/profile.entity';
import { ProfileNotFoundException } from '../exceptions/profile-not-found.exception';
import type { IProfileRepository } from '../repositories/profile.repository.interface';

export class GetProfileByUsernameUseCase {
	public constructor(private readonly profileRepository: IProfileRepository) {}

	public async execute(username: string): Promise<PublicProfileEntity> {
		const profile = await this.profileRepository.findByUsername(username);

		if (!profile) {
			throw new ProfileNotFoundException(username);
		}

		return {
			username: profile.username,
			firstName: profile.firstName,
			lastName: profile.lastName,
			avatarUrl: profile.avatarUrl,
			bio: profile.bio,
			createdAt: profile.createdAt,
		};
	}
}
