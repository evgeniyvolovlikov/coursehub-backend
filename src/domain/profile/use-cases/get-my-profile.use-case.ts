import type { ProfileEntity } from '../entities/profile.entity';
import { ProfileNotFoundException } from '../exceptions/profile-not-found.exception';
import type { IProfileRepository } from '../repositories/profile.repository.interface';

export class GetMyProfileUseCase {
	public constructor(private readonly profileRepository: IProfileRepository) {}

	public async execute(userId: string): Promise<ProfileEntity> {
		const profile = await this.profileRepository.findByUserId(userId);

		if (!profile) {
			throw new ProfileNotFoundException(`userId: ${userId}`);
		}

		return profile;
	}
}
