import type { ProfileEntity } from '../entities/profile.entity';
import { ProfileNotFoundException } from '../exceptions/profile-not-found.exception';
import { UsernameAlreadyExistsException } from '../exceptions/username-already-exists.exception';
import type { IProfileRepository } from '../repositories/profile.repository.interface';

export class UpdateProfileUseCase {
	public constructor(private readonly profileRepository: IProfileRepository) {}

	public async execute(
		userId: string,
		payload: Partial<
			Omit<
				ProfileEntity,
				'id' | 'userId' | 'createdAt' | 'updatedAt' | 'accounts' | 'role'
			>
		>,
	): Promise<ProfileEntity> {
		const existingProfile = await this.profileRepository.findByUserId(userId);

		if (!existingProfile) {
			throw new ProfileNotFoundException(`userId: ${userId}`);
		}

		if (payload.username && payload.username !== existingProfile.username) {
			const profileWithSameUsername = await this.profileRepository.findByUsername(
				payload.username,
			);
			if (profileWithSameUsername) {
				throw new UsernameAlreadyExistsException(payload.username);
			}
		}

		return this.profileRepository.update(userId, payload);
	}
}
