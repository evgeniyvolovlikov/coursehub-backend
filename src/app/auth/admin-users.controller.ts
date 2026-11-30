import {
	Body,
	Controller,
	HttpCode,
	HttpStatus,
	Param,
	ParseUUIDPipe,
	Patch,
	UseGuards,
} from '@nestjs/common';
import {
	ApiBearerAuth,
	ApiForbiddenResponse,
	ApiNotFoundResponse,
	ApiOkResponse,
	ApiOperation,
	ApiTags,
} from '@nestjs/swagger';

import type { UserRole } from '@domain/user/entities/user.entity';
import { ChangeUserRoleUseCase } from '@domain/user/use-cases/change-user-role.use-case';

import { CurrentUser } from './decorators/current-user.decorator';
import { Roles } from './decorators/roles.decorator';
import { ChangeUserRoleDto } from './dto/change-user-role.dto';
import { RolesGuard } from './guards/roles.guard';
import type { JwtPayload } from './strategies/jwt.strategy';

interface ChangeUserRoleResponse {
	id: string;
	role: UserRole;
	/** false — роль сохранена, но старые токены доживут до TTL (Redis был недоступен) */
	accessRevoked: boolean;
}

@ApiTags('Admin: users')
@ApiBearerAuth('access-token')
@Controller('admin/users')
@UseGuards(RolesGuard)
@Roles('ADMIN')
export class AdminUsersController {
	public constructor(private readonly changeUserRoleUseCase: ChangeUserRoleUseCase) {}

	@Patch(':id/role')
	@HttpCode(HttpStatus.OK)
	@ApiOperation({
		summary: 'Изменить роль пользователя',
		description:
			'Роль применяется сразу: действующие access-токены пользователя отзываются, ' +
			'клиент прозрачно обновит токен через /auth/refresh и получит новую роль. ADMIN only',
	})
	@ApiOkResponse({ description: 'Роль изменена' })
	@ApiNotFoundResponse({ description: 'Пользователь не найден' })
	@ApiForbiddenResponse({
		description: 'Нужна роль ADMIN или попытка изменить собственную роль',
	})
	public async changeRole(
		@Param('id', ParseUUIDPipe) id: string,
		@Body() dto: ChangeUserRoleDto,
		@CurrentUser() actor: JwtPayload,
	): Promise<ChangeUserRoleResponse> {
		const { user, accessRevoked } = await this.changeUserRoleUseCase.execute(
			actor.sub,
			id,
			dto.role,
		);
		// Явная проекция ответа: не отдаём наружу связанные аккаунты провайдеров
		return { id: user.id, role: user.role, accessRevoked };
	}
}
