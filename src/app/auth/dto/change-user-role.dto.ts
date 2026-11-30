import { ApiProperty } from '@nestjs/swagger';

import { IsIn } from 'class-validator';

import type { UserRole } from '@domain/user/entities/user.entity';

const USER_ROLES: UserRole[] = ['USER', 'ADMIN'];

export class ChangeUserRoleDto {
	@ApiProperty({ enum: USER_ROLES, example: 'USER' })
	@IsIn(USER_ROLES)
	public role!: UserRole;
}
