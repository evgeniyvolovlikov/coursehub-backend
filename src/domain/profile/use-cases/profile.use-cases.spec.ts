import type { ProfileEntity } from '../entities/profile.entity';
import { ProfileNotFoundException } from '../exceptions/profile-not-found.exception';
import { UsernameAlreadyExistsException } from '../exceptions/username-already-exists.exception';
import type {
	IProfileRepository,
	ProfileCreateInput,
	ProfileUpdateInput,
} from '../repositories/profile.repository.interface';
import { CreateProfileUseCase } from './create-profile.use-case';
import { GetMyProfileUseCase } from './get-my-profile.use-case';
import { GetProfileByUsernameUseCase } from './get-profile-by-username.use-case';
import { UpdateProfileUseCase } from './update-profile.use-case';

const AT = new Date('2026-10-29T00:00:00Z');

class FakeProfileRepository implements IProfileRepository {
	public readonly profiles = new Map<string, ProfileEntity>();

	public async findByUserId(userId: string): Promise<ProfileEntity | null> {
		return this.profiles.get(userId) ?? null;
	}

	public async findByUsername(username: string): Promise<ProfileEntity | null> {
		return [...this.profiles.values()].find((p) => p.username === username) ?? null;
	}

	public async create(data: ProfileCreateInput): Promise<ProfileEntity> {
		const profile: ProfileEntity = {
			...data,
			id: `profile-${data.userId}`,
			accounts: [],
			role: 'USER',
			createdAt: AT,
			updatedAt: AT,
		};
		this.profiles.set(data.userId, profile);
		return profile;
	}

	public async update(userId: string, data: ProfileUpdateInput): Promise<ProfileEntity> {
		const current = this.profiles.get(userId);
		if (!current) throw new Error('profile not found');
		const updated = { ...current, ...data };
		this.profiles.set(userId, updated);
		return updated;
	}
}

async function setup(): Promise<FakeProfileRepository> {
	const repo = new FakeProfileRepository();
	const create = new CreateProfileUseCase(repo);
	await create.execute({ userId: 'u1', username: 'anna', firstName: 'Анна' });
	await create.execute({ userId: 'u2', username: 'boris' });
	return repo;
}

describe('профиль', () => {
	it('создаётся с пустыми необязательными полями', async () => {
		const repo = await setup();
		expect(repo.profiles.get('u2')).toMatchObject({
			firstName: null,
			lastName: null,
			avatarUrl: null,
			bio: null,
		});
	});

	it('свой профиль: есть или 404', async () => {
		const get = new GetMyProfileUseCase(await setup());
		await expect(get.execute('u1')).resolves.toMatchObject({ username: 'anna' });
		await expect(get.execute('nope')).rejects.toBeInstanceOf(ProfileNotFoundException);
	});

	it('публичный профиль без служебных полей', async () => {
		const get = new GetProfileByUsernameUseCase(await setup());
		const profile = await get.execute('anna');
		expect(Object.keys(profile).sort()).toEqual(
			['avatarUrl', 'bio', 'createdAt', 'firstName', 'lastName', 'username'].sort(),
		);
		await expect(get.execute('nope')).rejects.toBeInstanceOf(ProfileNotFoundException);
	});

	it('обновление: занятое имя → 409, своё имя не конфликт', async () => {
		const update = new UpdateProfileUseCase(await setup());
		await expect(update.execute('u1', { username: 'boris' })).rejects.toBeInstanceOf(
			UsernameAlreadyExistsException,
		);
		await expect(
			update.execute('u1', { username: 'anna', bio: 'Angular' }),
		).resolves.toMatchObject({ bio: 'Angular' });
		await expect(update.execute('nope', {})).rejects.toBeInstanceOf(
			ProfileNotFoundException,
		);
	});
});
