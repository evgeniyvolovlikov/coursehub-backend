import type { DomainLogger } from '@domain/shared/logger.port';

import type { UserEntity, UserRole } from '../entities/user.entity';
import { CannotChangeOwnRoleException } from '../exceptions/cannot-change-own-role.exception';
import { InvalidRefreshTokenException } from '../exceptions/invalid-refresh-token.exception';
import { UserHasContentException } from '../exceptions/user-has-content.exception';
import { UserNotFoundException } from '../exceptions/user-not-found.exception';
import type { AccessTokenRevoker } from '../ports/access-token-revoker.port';
import type { RefreshTokenPolicy } from '../refresh-token-policy';
import type {
	ClaimRefreshTokenResult,
	CreateRefreshTokenData,
	IUserRepository,
	RefreshTokenRecord,
} from '../repositories/user.repository.interface';
import { hashOpaqueToken } from '../utils/opaque-token.util';
import { ChangeUserRoleUseCase } from './change-user-role.use-case';
import { DeleteAccountUseCase } from './delete-account.use-case';
import { IssueSessionUseCase } from './issue-session.use-case';
import { LogoutAllUseCase } from './logout-all.use-case';
import { LogoutUseCase } from './logout.use-case';
import { RefreshTokensUseCase } from './refresh-tokens.use-case';

const POLICY: RefreshTokenPolicy = { ttlMs: 60_000, reuseGraceMs: 10_000 };
const META = { userAgent: 'jest', ip: '127.0.0.1' };

interface StoredToken extends RefreshTokenRecord {
	tokenHash: string;
}

/** Пользователи и refresh-токены в памяти: claim атомарно помечает токен использованным */
class FakeSessionRepository {
	public readonly users = new Map<string, UserEntity>();
	public readonly tokens = new Map<string, StoredToken>();
	public authors = new Set<string>();
	private family = 0;

	public addUser(id: string, role: UserRole = 'USER'): UserEntity {
		const at = new Date('2026-10-29T00:00:00Z');
		const user: UserEntity = {
			id,
			role,
			createdAt: at,
			updatedAt: at,
		};
		this.users.set(id, user);
		return user;
	}

	public async findById(id: string): Promise<UserEntity | null> {
		return this.users.get(id) ?? null;
	}

	public async hasAuthoredContent(userId: string): Promise<boolean> {
		return this.authors.has(userId);
	}

	public async updateRole(userId: string, role: UserRole): Promise<UserEntity> {
		const user = this.users.get(userId);
		if (!user) throw new Error('user not found');
		const updated = { ...user, role };
		this.users.set(userId, updated);
		return updated;
	}

	public async deleteById(id: string): Promise<void> {
		this.users.delete(id);
		for (const [hash, token] of this.tokens) {
			if (token.userId === id) this.tokens.delete(hash); // ON DELETE CASCADE
		}
	}

	public async saveRefreshToken(data: CreateRefreshTokenData): Promise<void> {
		this.tokens.set(data.tokenHash, {
			tokenHash: data.tokenHash,
			userId: data.userId,
			familyId: data.familyId ?? `family-${++this.family}`,
			expiresAt: data.expiresAt,
			usedAt: null,
		});
	}

	public async claimRefreshToken(
		tokenHash: string,
		usedAt: Date,
	): Promise<ClaimRefreshTokenResult> {
		const token = this.tokens.get(tokenHash);
		if (!token) return { claimed: false, record: null };
		if (token.usedAt !== null) return { claimed: false, record: { ...token } };
		token.usedAt = usedAt;
		return { claimed: true, record: { ...token } };
	}

	public async revokeRefreshTokenFamily(familyId: string): Promise<void> {
		for (const [hash, token] of this.tokens) {
			if (token.familyId === familyId) this.tokens.delete(hash);
		}
	}

	public async revokeRefreshTokenFamilyByHash(tokenHash: string): Promise<void> {
		const token = this.tokens.get(tokenHash);
		if (token) await this.revokeRefreshTokenFamily(token.familyId);
	}

	public async revokeAllRefreshTokens(userId: string): Promise<void> {
		for (const [hash, token] of this.tokens) {
			if (token.userId === userId) this.tokens.delete(hash);
		}
	}
}

class FakeRevoker implements AccessTokenRevoker {
	public readonly revoked: string[] = [];
	public available = true;

	public async revokeAllForUser(userId: string): Promise<boolean> {
		if (!this.available) return false;
		this.revoked.push(userId);
		return true;
	}
}

const logger: DomainLogger = { log: jest.fn(), warn: jest.fn() };

function setup(): {
	repo: FakeSessionRepository;
	revoker: FakeRevoker;
	issue: IssueSessionUseCase;
	refresh: RefreshTokensUseCase;
} {
	const repo = new FakeSessionRepository();
	const users = repo as unknown as IUserRepository;
	const issue = new IssueSessionUseCase(users, POLICY);
	return {
		repo,
		revoker: new FakeRevoker(),
		issue,
		refresh: new RefreshTokensUseCase(users, POLICY, issue, logger),
	};
}

const reasonOf = (error: unknown): string | undefined =>
	error instanceof InvalidRefreshTokenException ? error.reason : undefined;

describe('сессии: выпуск и ротация refresh-токена', () => {
	afterEach(() => {
		jest.useRealTimers();
	});

	it('в базе хранится только хэш, срок — из политики', async () => {
		const { repo, issue } = setup();
		const before = Date.now();
		const token = await issue.execute('u1', META);

		const stored = repo.tokens.get(hashOpaqueToken(token));
		expect(stored).toBeDefined();
		expect(repo.tokens.has(token)).toBe(false);
		expect(stored?.expiresAt.getTime()).toBeGreaterThanOrEqual(before + POLICY.ttlMs);
	});

	it('ротация: новый токен в том же семействе, старый одноразовый', async () => {
		const { repo, issue, refresh } = setup();
		repo.addUser('u1');
		const first = await issue.execute('u1', META);

		const { user, refreshToken } = await refresh.execute(first, META);
		expect(user.id).toBe('u1');
		expect(refreshToken).not.toBe(first);
		expect(repo.tokens.get(hashOpaqueToken(refreshToken))?.familyId).toBe(
			repo.tokens.get(hashOpaqueToken(first))?.familyId,
		);
	});

	it('повтор сразу — гонка вкладок: 401 без отзыва сессии', async () => {
		const { repo, issue, refresh } = setup();
		repo.addUser('u1');
		const first = await issue.execute('u1', META);
		const { refreshToken } = await refresh.execute(first, META);

		const error = await refresh.execute(first, META).catch((e: unknown) => e);
		expect(reasonOf(error)).toBe('concurrent');
		expect(repo.tokens.has(hashOpaqueToken(refreshToken))).toBe(true);
	});

	it('повтор после grace-окна — кража: отзывается всё семейство', async () => {
		const { repo, issue, refresh } = setup();
		repo.addUser('u1');
		const first = await issue.execute('u1', META);
		const { refreshToken } = await refresh.execute(first, META);

		jest.useFakeTimers({ now: Date.now() + POLICY.reuseGraceMs + 1 });
		const error = await refresh.execute(first, META).catch((e: unknown) => e);
		expect(reasonOf(error)).toBe('reused');
		expect(repo.tokens.has(hashOpaqueToken(refreshToken))).toBe(false);
		expect(logger.warn).toHaveBeenCalled();
	});

	it('неизвестный, просроченный токен и удалённый пользователь → 401', async () => {
		const { repo, issue, refresh } = setup();
		await expect(
			refresh.execute('nope', META).catch((e: unknown) => reasonOf(e)),
		).resolves.toBe('unknown');

		const orphan = await issue.execute('ghost', META);
		await expect(
			refresh.execute(orphan, META).catch((e: unknown) => reasonOf(e)),
		).resolves.toBe('user_deleted');

		repo.addUser('u1');
		const expired = await issue.execute('u1', META);
		jest.useFakeTimers({ now: Date.now() + POLICY.ttlMs + 1 });
		await expect(
			refresh.execute(expired, META).catch((e: unknown) => reasonOf(e)),
		).resolves.toBe('expired');
	});
});

describe('выход', () => {
	it('logout отзывает семейство своей сессии, без cookie ничего не делает', async () => {
		const { repo, issue, refresh } = setup();
		repo.addUser('u1');
		const first = await issue.execute('u1', META);
		const other = await issue.execute('u1', META);
		const { refreshToken } = await refresh.execute(first, META);
		const logout = new LogoutUseCase(repo as unknown as IUserRepository);

		await logout.execute(undefined);
		expect(repo.tokens.size).toBe(3);
		await logout.execute(refreshToken);
		expect([...repo.tokens.keys()]).toEqual([hashOpaqueToken(other)]);
	});

	it('logout на всех устройствах: refresh удалены, access отозваны', async () => {
		const { repo, revoker, issue } = setup();
		await issue.execute('u1', META);
		await issue.execute('u1', META);
		await issue.execute('u2', META);
		const useCase = new LogoutAllUseCase(repo as unknown as IUserRepository, revoker);

		await expect(useCase.execute('u1')).resolves.toEqual({ accessRevoked: true });
		expect(repo.tokens.size).toBe(1);

		revoker.available = false;
		await expect(useCase.execute('u2')).resolves.toEqual({ accessRevoked: false });
		expect(repo.tokens.size).toBe(0);
	});
});

describe('аккаунт и роли', () => {
	it('удаление аккаунта: сессии и access-токены отзываются', async () => {
		const { repo, revoker, issue } = setup();
		repo.addUser('u1');
		await issue.execute('u1', META);
		const useCase = new DeleteAccountUseCase(repo as unknown as IUserRepository, revoker);

		await useCase.execute('u1');
		expect(repo.users.has('u1')).toBe(false);
		expect(repo.tokens.size).toBe(0);
		expect(revoker.revoked).toEqual(['u1']);
		await expect(useCase.execute('u1')).rejects.toBeInstanceOf(UserNotFoundException);
	});

	it('автора контента удалить нельзя', async () => {
		const { repo, revoker } = setup();
		repo.addUser('author');
		repo.authors.add('author');
		await expect(
			new DeleteAccountUseCase(repo as unknown as IUserRepository, revoker).execute(
				'author',
			),
		).rejects.toBeInstanceOf(UserHasContentException);
		expect(repo.users.has('author')).toBe(true);
	});

	it('смена роли: свою нельзя, повтор не отзывает токены, новая — отзывает', async () => {
		const { repo, revoker } = setup();
		repo.addUser('admin', 'ADMIN');
		repo.addUser('u1');
		const useCase = new ChangeUserRoleUseCase(repo as unknown as IUserRepository, revoker);

		await expect(useCase.execute('admin', 'admin', 'USER')).rejects.toBeInstanceOf(
			CannotChangeOwnRoleException,
		);
		await expect(useCase.execute('admin', 'nope', 'ADMIN')).rejects.toBeInstanceOf(
			UserNotFoundException,
		);

		await useCase.execute('admin', 'u1', 'USER');
		expect(revoker.revoked).toEqual([]);

		const result = await useCase.execute('admin', 'u1', 'ADMIN');
		expect(result).toMatchObject({ user: { role: 'ADMIN' }, accessRevoked: true });
		expect(revoker.revoked).toEqual(['u1']);
	});
});
