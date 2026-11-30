import { Injectable } from '@nestjs/common';

import type { Profile } from '@prisma/client';

import type { ProfileEntity } from '@domain/profile/entities/profile.entity';
import type { IProfileRepository } from '@domain/profile/repositories/profile.repository.interface';
import { AuthProvider, OAuthAccountEntity, UserRole } from '@domain/user/entities/user.entity';

import { PrismaService } from '../../database/prisma.service';

type ProfileWithAccounts = Profile & {
	user: {
		accounts: OAuthAccountEntity[];
		role: UserRole;
	};
};

@Injectable()
export class PrismaProfileRepository implements IProfileRepository {
	public constructor(private readonly prisma: PrismaService) {}

	private mapToEntity(record: ProfileWithAccounts): ProfileEntity {
		return {
			id: record.id,
			userId: record.userId,
			username: record.username,
			firstName: record.firstName ?? null,
			lastName: record.lastName ?? null,
			avatarUrl: record.avatarUrl ?? null,
			accounts: record.user.accounts.map((acc) => ({
				provider: acc.provider as AuthProvider,
				providerId: acc.providerId,
			})),
			bio: record.bio ?? null,
			role: record.user.role as UserRole,
			createdAt: record.createdAt,
			updatedAt: record.updatedAt,
		};
	}

	public async findByUserId(userId: string): Promise<ProfileEntity | null> {
		const record = await this.prisma.profile.findUnique({
			where: { userId },
			include: {
				user: {
					select: {
						accounts: true,
						role: true,
					},
				},
			},
		});
		return record ? this.mapToEntity(record) : null;
	}

	public async findByUsername(username: string): Promise<ProfileEntity | null> {
		const record = await this.prisma.profile.findUnique({
			where: { username },
			include: {
				user: {
					select: {
						accounts: true,
						role: true,
					},
				},
			},
		});
		return record ? this.mapToEntity(record) : null;
	}

	public async create(
		data: Omit<ProfileEntity, 'id' | 'accounts' | 'createdAt' | 'updatedAt' | 'role'>,
	): Promise<ProfileEntity> {
		const record = await this.prisma.profile.create({
			data: {
				userId: data.userId,
				username: data.username,
				firstName: data.firstName,
				lastName: data.lastName,
				avatarUrl: data.avatarUrl,
				bio: data.bio,
			},
			include: {
				user: {
					select: {
						accounts: true,
						role: true,
					},
				},
			},
		});
		return this.mapToEntity(record);
	}

	public async update(
		userId: string,
		data: Partial<
			Omit<
				ProfileEntity,
				'id' | 'userId' | 'createdAt' | 'updatedAt' | 'accounts' | 'role'
			>
		>,
	): Promise<ProfileEntity> {
		const record = await this.prisma.profile.update({
			where: { userId },
			data,
			include: {
				user: {
					select: {
						accounts: true,
						role: true,
					},
				},
			},
		});
		return this.mapToEntity(record);
	}
}
