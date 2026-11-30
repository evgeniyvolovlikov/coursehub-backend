import { Injectable } from '@nestjs/common';

import { type Account, Prisma, type User } from '@prisma/client';

import type { AuthProvider, UserEntity, UserRole } from '@domain/user/entities/user.entity';
import { UserAlreadyExistsException } from '@domain/user/exceptions/user-already-exists.exception';
import type {
	ClaimRefreshTokenResult,
	ConsentRecordData,
	CreateRefreshTokenData,
	CreateUserData,
	IUserRepository,
} from '@domain/user/repositories/user.repository.interface';

import { parseAuthProvider, parseUserRole } from '@infrastructure/shared/mappers/enum.mapper';

import { PrismaService } from '../../database/prisma.service';

type UserWithAccounts = User & { accounts?: Account[] };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const isUniqueViolation = (error: any): boolean =>
	error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

@Injectable()
export class PrismaUserRepository implements IUserRepository {
	public constructor(private readonly prisma: PrismaService) {}

	private mapToEntity(record: UserWithAccounts): UserEntity {
		return {
			id: record.id,
			// Валидируем enum из БД вместо слепого `as`: рассинхрон схемы виден сразу (500 + Sentry)
			role: parseUserRole(record.role),
			...(record.accounts && {
				accounts: record.accounts.map((acc) => ({
					provider: parseAuthProvider(acc.provider),
					providerId: acc.providerId,
				})),
			}),
			createdAt: record.createdAt,
			updatedAt: record.updatedAt,
		};
	}

	public async findById(id: string): Promise<UserEntity | null> {
		const record = await this.prisma.user.findUnique({
			where: { id },
			include: { accounts: true },
		});
		return record ? this.mapToEntity(record) : null;
	}

	public async findFirstAdmin(): Promise<UserEntity | null> {
		const record = await this.prisma.user.findFirst({
			where: { role: 'ADMIN' },
			orderBy: { createdAt: 'asc' },
			include: { accounts: true },
		});
		return record ? this.mapToEntity(record) : null;
	}

	public async findUnlinkedAdmin(): Promise<UserEntity | null> {
		const record = await this.prisma.user.findFirst({
			where: { role: 'ADMIN', accounts: { none: {} } },
			orderBy: { createdAt: 'asc' },
			include: { accounts: true },
		});
		return record ? this.mapToEntity(record) : null;
	}

	public async findByProvider(
		provider: AuthProvider,
		providerId: string,
	): Promise<UserEntity | null> {
		// Поиск по уникальному индексу accounts(provider, providerId) вместо findFirst по relation-фильтру
		const account = await this.prisma.account.findUnique({
			where: { provider_providerId: { provider, providerId } },
			select: { user: { include: { accounts: true } } },
		});
		return account ? this.mapToEntity(account.user) : null;
	}

	public async create(data: CreateUserData): Promise<UserEntity> {
		try {
			const record = await this.prisma.user.create({
				data: {
					role: data.role ?? 'USER',
					...(data.profile && {
						profile: {
							create: {
								username: data.profile.username,
								avatarUrl: data.profile.avatarUrl ?? null,
							},
						},
					}),
					...(data.provider && data.providerId
						? {
								accounts: {
									create: [
										{
											provider: data.provider,
											providerId: data.providerId,
										},
									],
								},
							}
						: {}),
				},
				include: { accounts: true },
			});
			return this.mapToEntity(record);
		} catch (error) {
			// Перевод инфраструктурной ошибки в доменную — domain не знает про коды Prisma
			if (isUniqueViolation(error)) throw new UserAlreadyExistsException();
			throw error;
		}
	}

	public async linkAccount(
		userId: string,
		provider: AuthProvider,
		providerId: string,
	): Promise<void> {
		// skipDuplicates: параллельный OAuth-callback не превращается в 500/409
		await this.prisma.account.createMany({
			data: [{ userId, provider, providerId }],
			skipDuplicates: true,
		});
	}

	public async fillMissingAvatar(userId: string, avatarUrl: string): Promise<void> {
		// updateMany: условие «фото ещё нет» проверяется в том же UPDATE, без гонки чтения
		await this.prisma.profile.updateMany({
			where: { userId, avatarUrl: null },
			data: { avatarUrl },
		});
	}

	public async ensureProfile(
		userId: string,
		profile: { username: string; avatarUrl: string | null },
	): Promise<boolean> {
		// ON CONFLICT DO NOTHING (skipDuplicates) по userId: проверка «профиля нет» и вставка —
		// одна операция, параллельный вход не упадёт на уникальном индексе
		const { count } = await this.prisma.profile.createMany({
			data: [{ userId, username: profile.username, avatarUrl: profile.avatarUrl }],
			skipDuplicates: true,
		});
		return count > 0;
	}

	public async recordConsent(data: ConsentRecordData): Promise<boolean> {
		// ON CONFLICT DO NOTHING по (userId, kind, version): повторный вход — без дубля и без гонки
		const { count } = await this.prisma.userConsent.createMany({
			data: [
				{
					userId: data.userId,
					kind: data.kind,
					version: data.version,
					ip: data.ip,
					userAgent: data.userAgent,
				},
			],
			skipDuplicates: true,
		});
		return count > 0;
	}

	public async hasAuthoredContent(userId: string): Promise<boolean> {
		const article = await this.prisma.article.findFirst({
			where: { authorId: userId },
			select: { id: true },
		});
		return article !== null;
	}

	public async updateRole(userId: string, role: UserRole): Promise<UserEntity> {
		const record = await this.prisma.user.update({
			where: { id: userId },
			data: { role },
			include: { accounts: true },
		});
		return this.mapToEntity(record);
	}

	public async deleteById(id: string): Promise<void> {
		// У analytics_events нет FK на users (события гостей и ботов тоже там): каскада нет,
		// поэтому идентификатор удалённого пользователя стираем явно — статистика остаётся
		// обезличенной, как обещает политика обработки ПДн
		await this.prisma.$transaction([
			this.prisma.analyticsEvent.updateMany({
				where: { userId: id },
				data: { userId: null },
			}),
			this.prisma.user.delete({ where: { id } }),
		]);
	}

	// --- Refresh tokens ---

	public async saveRefreshToken(data: CreateRefreshTokenData): Promise<void> {
		await this.prisma.refreshToken.create({
			data: {
				userId: data.userId,
				tokenHash: data.tokenHash,
				...(data.familyId ? { familyId: data.familyId } : {}),
				expiresAt: data.expiresAt,
				userAgent: data.userAgent ?? null,
				ip: data.ip ?? null,
			},
		});
	}

	public async claimRefreshToken(
		tokenHash: string,
		usedAt: Date,
	): Promise<ClaimRefreshTokenResult> {
		// UPDATE ... WHERE usedAt IS NULL атомарен: из параллельных запросов «выиграет» ровно один.
		// Транзакция не нужна — гарантию даёт сама строка UPDATE.
		const { count } = await this.prisma.refreshToken.updateMany({
			where: { tokenHash, usedAt: null },
			data: { usedAt },
		});
		const record = await this.prisma.refreshToken.findUnique({
			where: { tokenHash },
			select: { userId: true, familyId: true, expiresAt: true, usedAt: true },
		});
		return { claimed: count === 1, record };
	}

	public async revokeRefreshTokenFamily(familyId: string): Promise<void> {
		await this.prisma.refreshToken.deleteMany({ where: { familyId } });
	}

	public async revokeRefreshTokenFamilyByHash(tokenHash: string): Promise<void> {
		// Один запрос вместо find + deleteMany; параметры передаются через tagged template (без SQL-инъекций)
		await this.prisma.$executeRaw`
			DELETE FROM "refresh_tokens"
			WHERE "familyId" IN (
				SELECT "familyId" FROM "refresh_tokens" WHERE "tokenHash" = ${tokenHash}
			)`;
	}

	public async revokeAllRefreshTokens(userId: string): Promise<void> {
		await this.prisma.refreshToken.deleteMany({ where: { userId } });
	}

	public async deleteExpiredRefreshTokens(now: Date): Promise<number> {
		// Использует индекс refresh_tokens_expiresAt_idx
		const { count } = await this.prisma.refreshToken.deleteMany({
			where: { expiresAt: { lt: now } },
		});
		return count;
	}
}
