import { Module } from '@nestjs/common';

import { CreateProfileUseCase } from '@domain/profile/use-cases/create-profile.use-case';
import { GetMyProfileUseCase } from '@domain/profile/use-cases/get-my-profile.use-case';
import { GetProfileByUsernameUseCase } from '@domain/profile/use-cases/get-profile-by-username.use-case';
import { UpdateProfileUseCase } from '@domain/profile/use-cases/update-profile.use-case';
import { PROFILE_REPOSITORY_TOKEN } from '@domain/shared/repository-tokens';

import { PrismaProfileRepository } from '@infrastructure/profile/repositories/prisma-profile.repository';

import { provideUseCase } from '../app.providers';
import { ProfileController } from './profile.controller';

// Четыре одинаковые ручные фабрики заменены общим хелпером (DRY, как в остальных модулях)
@Module({
	controllers: [ProfileController],
	providers: [
		{ provide: PROFILE_REPOSITORY_TOKEN, useClass: PrismaProfileRepository },
		provideUseCase(CreateProfileUseCase, PROFILE_REPOSITORY_TOKEN),
		provideUseCase(GetMyProfileUseCase, PROFILE_REPOSITORY_TOKEN),
		provideUseCase(GetProfileByUsernameUseCase, PROFILE_REPOSITORY_TOKEN),
		provideUseCase(UpdateProfileUseCase, PROFILE_REPOSITORY_TOKEN),
	],
})
export class ProfileModule {}
