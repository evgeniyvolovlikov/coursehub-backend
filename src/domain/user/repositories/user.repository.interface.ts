import type { AuthProvider, UserEntity, UserRole } from '../entities/user.entity';
import type { ConsentKind } from '../utils/consent-policy';

export interface CreateRefreshTokenData {
	userId: string;
	tokenHash: string;
	expiresAt: Date;
	userAgent?: string | null;
	ip?: string | null;
	/** Не задан → новое семейство (новый вход); задан → ротация внутри сессии */
	familyId?: string;
}

export interface RefreshTokenRecord {
	userId: string;
	familyId: string;
	expiresAt: Date;
	usedAt: Date | null;
}

/**
 * claimed=true — именно этот вызов атомарно пометил токен использованным.
 * Решения «reuse / concurrent / expired» принимает use-case, а не репозиторий:
 * раньше вся логика reuse detection жила в Prisma-репозитории (бизнес-правила в инфраструктуре).
 */
export interface ClaimRefreshTokenResult {
	claimed: boolean;
	record: RefreshTokenRecord | null;
}

export interface ConsentRecordData {
	userId: string;
	kind: ConsentKind;
	/** Проверенная редакция ГГГГ-ММ-ДД (isConsentVersion) */
	version: string;
	ip: string | null;
	userAgent: string | null;
}

export interface CreateUserData {
	role?: UserRole;
	provider?: AuthProvider; // было string — тип домена гарантирует корректный enum
	providerId?: string;
	profile?: { username: string; avatarUrl?: string | null };
}

export interface IUserRepository {
	findById(id: string): Promise<UserEntity | null>;
	/** Самый ранний администратор — автор материалов seed'а; null — админов нет */
	findFirstAdmin(): Promise<UserEntity | null>;
	/**
	 * Администратор без привязанного способа входа (создан seed'ом до первого входа):
	 * к нему привязывается вход под ADMIN_YANDEX_LOGIN. null — такого нет.
	 */
	findUnlinkedAdmin(): Promise<UserEntity | null>;
	findByProvider(provider: AuthProvider, providerId: string): Promise<UserEntity | null>;
	/** @throws UserAlreadyExistsException при нарушении уникальности */
	create(data: CreateUserData): Promise<UserEntity>;
	/** Идемпотентно: повторная привязка того же аккаунта не падает */
	linkAccount(userId: string, provider: AuthProvider, providerId: string): Promise<void>;
	/**
	 * Фото из OAuth-провайдера — только если в профиле его ещё нет: аккаунт, созданный
	 * seed'ом или до привязки провайдера, получает аватар при следующем входе, а уже
	 * заданное фото не перезаписывается. Идемпотентно.
	 */
	fillMissingAvatar(userId: string, avatarUrl: string): Promise<void>;
	/**
	 * Создаёт профиль, если у пользователя его нет (строку profiles удалили вручную или
	 * она потерялась при переносе данных). Существующий профиль не трогает. Идемпотентно
	 * и без гонки: два параллельных входа не создадут два профиля.
	 * @returns true — профиль был создан этим вызовом
	 */
	ensureProfile(
		userId: string,
		profile: { username: string; avatarUrl: string | null },
	): Promise<boolean>;
	/**
	 * Согласие пользователя на редакцию документа. Идемпотентно (вид + редакция уникальны).
	 * @returns true — записано этим вызовом
	 */
	recordConsent(data: ConsentRecordData): Promise<boolean>;
	hasAuthoredContent(userId: string): Promise<boolean>;
	updateRole(userId: string, role: UserRole): Promise<UserEntity>;
	/**
	 * Сессии, профиль, прогресс и согласия удаляются каскадом (FK ON DELETE CASCADE);
	 * события статистики остаются, но обезличиваются (userId → NULL) в той же транзакции
	 */
	deleteById(id: string): Promise<void>;

	// --- Refresh tokens ---
	saveRefreshToken(data: CreateRefreshTokenData): Promise<void>;
	claimRefreshToken(tokenHash: string, usedAt: Date): Promise<ClaimRefreshTokenResult>;
	revokeRefreshTokenFamily(familyId: string): Promise<void>;
	revokeRefreshTokenFamilyByHash(tokenHash: string): Promise<void>;
	/** Все сессии пользователя на всех устройствах */
	revokeAllRefreshTokens(userId: string): Promise<void>;
	deleteExpiredRefreshTokens(now: Date): Promise<number>;
}
