import { randomBytes } from 'node:crypto';

import type { DomainLogger } from '@domain/shared/logger.port';

import type { AuthProvider, UserEntity } from '../entities/user.entity';
import { UserAlreadyExistsException } from '../exceptions/user-already-exists.exception';
import type { IUserRepository } from '../repositories/user.repository.interface';

export interface OAuthPayload {
	provider: AuthProvider;
	providerId: string;
	displayName: string;
	avatarUrl?: string | null;
	/**
	 * Вход под логином из ADMIN_YANDEX_LOGIN (проверен провайдером). Действует только на
	 * первый вход: привязка к админу из seed (без способа входа) или, если админов нет
	 * совсем, регистрация сразу админом. Уже зарегистрированных не повышает: понижение
	 * роли в админке не откатывается следующим входом, а логин, перешедший к другому
	 * аккаунту Яндекса, не даёт прав, пока админ уже привязан.
	 */
	grantAdmin?: boolean;
}

const USERNAME_BASE_MAX_LENGTH = 20;
const USERNAME_SUFFIX_BYTES = 4;
const FALLBACK_USERNAME = 'user';

/**
 * Вход через OAuth без почты: пользователь находится только по аккаунту провайдера
 * (provider + providerId). Почту не запрашиваем и не храним.
 */
export class AuthenticateOAuthUseCase {
	public constructor(
		private readonly userRepository: IUserRepository,
		private readonly logger: DomainLogger,
	) {}

	public async execute(payload: OAuthPayload): Promise<UserEntity> {
		const byProvider = await this.userRepository.findByProvider(
			payload.provider,
			payload.providerId,
		);
		if (byProvider) {
			await this.prepareExistingUser(byProvider.id, payload);
			return byProvider;
		}

		// Админ из seed'а ещё ни разу не входил: первый вход под ADMIN_YANDEX_LOGIN — это он
		const seededAdmin = payload.grantAdmin
			? await this.userRepository.findUnlinkedAdmin()
			: null;
		if (seededAdmin) {
			await this.userRepository.linkAccount(
				seededAdmin.id,
				payload.provider,
				payload.providerId,
			);
			this.logger.log('OAuth account linked to seeded admin', {
				userId: seededAdmin.id,
				provider: payload.provider,
			});
			await this.prepareExistingUser(seededAdmin.id, payload);
			return seededAdmin;
		}

		// Админом сразу — только первый пользователь сайта под ADMIN_YANDEX_LOGIN (seed ещё
		// не запускали). Если админ уже есть, совпадение логина прав не даёт
		const firstAdmin =
			payload.grantAdmin === true &&
			(await this.userRepository.findFirstAdmin()) === null;

		try {
			// Пользователь, аккаунт провайдера и профиль создаются одной операцией (nested create)
			const user = await this.userRepository.create({
				role: firstAdmin ? 'ADMIN' : 'USER',
				provider: payload.provider,
				providerId: payload.providerId,
				profile: {
					username: this.generateUsername(payload.displayName),
					avatarUrl: payload.avatarUrl ?? null,
				},
			});
			this.logger.log('New user registered', {
				userId: user.id,
				provider: payload.provider,
			});
			return user;
		} catch (error) {
			// Два параллельных первых входа: второй упёрся в уникальный индекс — берём созданного первым.
			// Репозиторий сам переводит P2002 в доменную ошибку: domain не знает кодов Prisma.
			if (!(error instanceof UserAlreadyExistsException)) throw error;
			const concurrent = await this.userRepository.findByProvider(
				payload.provider,
				payload.providerId,
			);
			if (!concurrent) throw error;
			return concurrent;
		}
	}

	/**
	 * Существующий пользователь без профиля (строку profiles удалили вручную) раньше
	 * входил успешно, но GET /profile/me отвечал 404 — фронт показывал «Не удалось войти».
	 * Профиль восстанавливается при входе: новый username, фото провайдера.
	 */
	private async prepareExistingUser(userId: string, payload: OAuthPayload): Promise<void> {
		const restored = await this.userRepository.ensureProfile(userId, {
			username: this.generateUsername(payload.displayName),
			avatarUrl: payload.avatarUrl ?? null,
		});
		if (restored) {
			this.logger.warn('Missing profile restored on OAuth login', {
				userId,
				provider: payload.provider,
			});
			return;
		}
		await this.fillMissingAvatar(userId, payload.avatarUrl);
	}

	/** Вход не должен падать из-за фото: ошибка записи только логируется */
	private async fillMissingAvatar(userId: string, avatarUrl?: string | null): Promise<void> {
		if (!avatarUrl) return;
		try {
			await this.userRepository.fillMissingAvatar(userId, avatarUrl);
		} catch (error) {
			this.logger.warn('OAuth avatar was not saved', {
				userId,
				error: (error as Error).message,
			});
		}
	}

	private generateUsername(displayName: string): string {
		const sanitized = displayName
			.normalize('NFD')
			.replace(/[̀-ͯ]/g, '')
			.toLowerCase()
			.replace(/[^a-z0-9]/g, '');

		const base =
			sanitized.length > 0
				? sanitized.slice(0, USERNAME_BASE_MAX_LENGTH)
				: FALLBACK_USERNAME;
		return base + '_' + randomBytes(USERNAME_SUFFIX_BYTES).toString('hex');
	}
}
