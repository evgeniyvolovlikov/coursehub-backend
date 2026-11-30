import type { DomainLogger } from '@domain/shared/logger.port';

import type { AuthProvider, UserEntity } from '../entities/user.entity';
import type {
	CreateUserData,
	IUserRepository,
} from '../repositories/user.repository.interface';
import { AuthenticateOAuthUseCase, type OAuthPayload } from './authenticate-oauth.use-case';

interface StoredProfile {
	username: string;
	avatarUrl: string | null;
}

/** Только то, что нужно входу через OAuth: users, accounts и profiles в памяти */
class FakeUserRepository {
	public readonly users = new Map<string, UserEntity>();
	public readonly profiles = new Map<string, StoredProfile>();
	private sequence = 0;

	public async findUnlinkedAdmin(): Promise<UserEntity | null> {
		return (
			[...this.users.values()].find(
				(user) => user.role === 'ADMIN' && (user.accounts ?? []).length === 0,
			) ?? null
		);
	}

	public async findFirstAdmin(): Promise<UserEntity | null> {
		return [...this.users.values()].find((user) => user.role === 'ADMIN') ?? null;
	}

	public async findByProvider(
		provider: AuthProvider,
		providerId: string,
	): Promise<UserEntity | null> {
		return (
			[...this.users.values()].find((user) =>
				user.accounts?.some(
					(account) =>
						account.provider === provider && account.providerId === providerId,
				),
			) ?? null
		);
	}

	public async create(data: CreateUserData): Promise<UserEntity> {
		this.sequence += 1;
		const now = new Date('2026-10-29T00:00:00Z');
		const user: UserEntity = {
			id: `user-${this.sequence}`,
			role: data.role ?? 'USER',
			accounts:
				data.provider && data.providerId
					? [{ provider: data.provider, providerId: data.providerId }]
					: [],
			createdAt: now,
			updatedAt: now,
		};
		this.users.set(user.id, user);
		if (data.profile) {
			this.profiles.set(user.id, {
				username: data.profile.username,
				avatarUrl: data.profile.avatarUrl ?? null,
			});
		}
		return user;
	}

	public async linkAccount(
		userId: string,
		provider: AuthProvider,
		providerId: string,
	): Promise<void> {
		const user = this.users.get(userId);
		if (!user) return;
		const accounts = user.accounts ?? [];
		if (!accounts.some((a) => a.provider === provider && a.providerId === providerId)) {
			user.accounts = [...accounts, { provider, providerId }];
		}
	}

	public async fillMissingAvatar(userId: string, avatarUrl: string): Promise<void> {
		const profile = this.profiles.get(userId);
		if (profile && profile.avatarUrl === null) profile.avatarUrl = avatarUrl;
	}

	public async ensureProfile(userId: string, profile: StoredProfile): Promise<boolean> {
		if (this.profiles.has(userId)) return false;
		this.profiles.set(userId, { ...profile });
		return true;
	}
}

const payload: OAuthPayload = {
	provider: 'YANDEX',
	providerId: 'ya-42',
	displayName: 'Иван Student',
	avatarUrl: 'https://avatars.yandex.net/42',
};

describe('AuthenticateOAuthUseCase', () => {
	let repository: FakeUserRepository;
	let warnings: string[];
	let useCase: AuthenticateOAuthUseCase;

	beforeEach(() => {
		repository = new FakeUserRepository();
		warnings = [];
		const logger: DomainLogger = {
			log: () => undefined,
			warn: (message) => {
				warnings.push(message);
			},
		};
		useCase = new AuthenticateOAuthUseCase(
			repository as unknown as IUserRepository,
			logger,
		);
	});

	it('первый вход: создаёт пользователя, аккаунт провайдера и профиль', async () => {
		const user = await useCase.execute(payload);

		expect(user).not.toHaveProperty('email');
		expect(user.role).toBe('USER');
		expect(user.accounts).toEqual([{ provider: 'YANDEX', providerId: 'ya-42' }]);
		const profile = repository.profiles.get(user.id);
		expect(profile?.username).toMatch(/^student_[0-9a-f]{8}$/);
		expect(profile?.avatarUrl).toBe(payload.avatarUrl);
	});

	it('повторный вход тем же провайдером: тот же пользователь, профиль не пересоздаётся', async () => {
		const first = await useCase.execute(payload);
		const username = repository.profiles.get(first.id)?.username;

		const second = await useCase.execute(payload);

		expect(second.id).toBe(first.id);
		expect(repository.users.size).toBe(1);
		expect(repository.profiles.get(first.id)?.username).toBe(username);
		expect(warnings).toEqual([]);
	});

	it('профиль удалён вручную: вход по провайдеру восстанавливает его', async () => {
		const user = await useCase.execute(payload);
		repository.profiles.delete(user.id);

		await useCase.execute(payload);

		const restored = repository.profiles.get(user.id);
		expect(restored?.username).toMatch(/^student_[0-9a-f]{8}$/);
		expect(restored?.avatarUrl).toBe(payload.avatarUrl);
		expect(warnings).toEqual(['Missing profile restored on OAuth login']);
	});

	it('админ из seed (без аккаунта): первый вход под ADMIN_YANDEX_LOGIN привязывается к нему', async () => {
		const seeded = await repository.create({ role: 'ADMIN' });

		const user = await useCase.execute({ ...payload, grantAdmin: true });

		expect(user.id).toBe(seeded.id);
		expect(repository.users.size).toBe(1);
		expect(repository.users.get(seeded.id)?.accounts).toEqual([
			{ provider: 'YANDEX', providerId: 'ya-42' },
		]);
		expect(repository.profiles.has(seeded.id)).toBe(true);
	});

	it('обычный вход к админу из seed не привязывается: создаётся новый пользователь', async () => {
		const seeded = await repository.create({ role: 'ADMIN' });

		const user = await useCase.execute(payload);

		expect(user.id).not.toBe(seeded.id);
		expect(user.role).toBe('USER');
		expect(repository.users.get(seeded.id)?.accounts).toEqual([]);
	});

	it('уже зарегистрированного совпадение логина не повышает: понижение роли не откатывается', async () => {
		const first = await useCase.execute(payload);

		const again = await useCase.execute({ ...payload, grantAdmin: true });

		expect(again.id).toBe(first.id);
		expect(repository.users.get(first.id)?.role).toBe('USER');
	});

	it('админ уже привязан: новый аккаунт с тем же логином регистрируется обычным пользователем', async () => {
		const admin = await useCase.execute({ ...payload, grantAdmin: true });
		expect(admin.role).toBe('ADMIN');

		const other = await useCase.execute({
			...payload,
			providerId: 'ya-777',
			grantAdmin: true,
		});

		expect(other.id).not.toBe(admin.id);
		expect(other.role).toBe('USER');
	});

	it('первый вход под ADMIN_YANDEX_LOGIN без админа из seed: новый пользователь сразу админ', async () => {
		const user = await useCase.execute({ ...payload, grantAdmin: true });

		expect(user.role).toBe('ADMIN');
	});

	it('профиль есть, но без фото: фото провайдера дописывается, username не меняется', async () => {
		const seeded = await repository.create({
			provider: 'YANDEX',
			providerId: 'ya-42',
			profile: { username: 'admin_cafe', avatarUrl: null },
		});

		await useCase.execute(payload);

		expect(repository.profiles.get(seeded.id)).toEqual({
			username: 'admin_cafe',
			avatarUrl: payload.avatarUrl,
		});
	});
});
