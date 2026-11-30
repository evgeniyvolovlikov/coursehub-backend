import {
	Body,
	Controller,
	Get,
	NotFoundException,
	Param,
	Patch,
	UseGuards,
} from '@nestjs/common';
import {
	ApiBearerAuth,
	ApiNotFoundResponse,
	ApiOkResponse,
	ApiOperation,
	ApiTags,
} from '@nestjs/swagger';

import { CurrentUser } from '@app/auth/decorators/current-user.decorator';
import { Public } from '@app/auth/decorators/public.decorator';
import { JwtAuthGuard } from '@app/auth/guards/jwt-auth.guard';
import type { JwtPayload } from '@app/auth/strategies/jwt.strategy';

import type {
	ProfileEntity,
	PublicProfileEntity,
} from '@domain/profile/entities/profile.entity';
import { GetMyProfileUseCase } from '@domain/profile/use-cases/get-my-profile.use-case';
import { GetProfileByUsernameUseCase } from '@domain/profile/use-cases/get-profile-by-username.use-case';
import { UpdateProfileUseCase } from '@domain/profile/use-cases/update-profile.use-case';

import { AppConfig } from '@shared/config/app-config.service';

import { UpdateProfileDto } from './dto/update-profile.dto';

@ApiTags('Profile')
@Controller('profile')
export class ProfileController {
	public constructor(
		private readonly getMyProfileUseCase: GetMyProfileUseCase,
		private readonly getProfileByUsernameUseCase: GetProfileByUsernameUseCase,
		private readonly updateProfileUseCase: UpdateProfileUseCase,
		private readonly config: AppConfig,
	) {}

	@Get('me')
	@UseGuards(JwtAuthGuard)
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Get my profile',
		description: "Returns the authenticated user's profile",
	})
	@ApiOkResponse({ description: 'Profile found', type: Object })
	@ApiNotFoundResponse({ description: 'Profile not found' })
	public async getMyProfile(@CurrentUser() user: JwtPayload): Promise<ProfileEntity> {
		return this.getMyProfileUseCase.execute(user.sub);
	}

	@Public()
	@Get(':username')
	@ApiOperation({
		summary: 'Get profile by username',
		description: 'Returns a public profile by username',
	})
	@ApiOkResponse({ description: 'Profile found', type: Object })
	@ApiNotFoundResponse({ description: 'Profile not found' })
	public async getProfile(@Param('username') username: string): Promise<PublicProfileEntity> {
		// Выключен на старте (PUBLIC_PROFILE_ENABLED=false): публичные данные пользователя —
		// распространение ПДн. Тот же 404, что у несуществующего профиля: наличие ника не раскрывается
		if (!this.config.features.publicProfile) {
			throw new NotFoundException();
		}
		return this.getProfileByUsernameUseCase.execute(username);
	}

	@Patch('me')
	@UseGuards(JwtAuthGuard)
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Update my profile',
		description: "Updates the authenticated user's profile",
	})
	@ApiOkResponse({ description: 'Profile updated', type: Object })
	@ApiNotFoundResponse({ description: 'Profile not found' })
	public async updateMyProfile(
		@CurrentUser() user: JwtPayload,
		@Body() dto: UpdateProfileDto,
	): Promise<ProfileEntity> {
		return this.updateProfileUseCase.execute(user.sub, dto);
	}
}
