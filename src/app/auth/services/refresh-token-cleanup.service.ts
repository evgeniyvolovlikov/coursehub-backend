import {
	Inject,
	Injectable,
	Logger,
	type OnApplicationBootstrap,
	type OnModuleDestroy,
} from '@nestjs/common';

import { USER_REPOSITORY_TOKEN } from '@domain/shared/repository-tokens';
import type { IUserRepository } from '@domain/user/repositories/user.repository.interface';

import { AppConfig } from '@shared/config/app-config.service';

/**
 * Периодическая очистка просроченных refresh-токенов. Раньше индекс по expiresAt был,
 * а удаления не было: таблица росла бесконечно (каждая ротация = новая строка).
 * Запуск в нескольких инстансах безопасен — DELETE идемпотентен.
 * Для крупных инсталляций лучше вынести в @nestjs/schedule/pg_cron/отдельный воркер.
 */
@Injectable()
export class RefreshTokenCleanupService implements OnApplicationBootstrap, OnModuleDestroy {
	private readonly logger = new Logger(RefreshTokenCleanupService.name);
	private timer?: NodeJS.Timeout;
	private running = false;

	public constructor(
		@Inject(USER_REPOSITORY_TOKEN) private readonly userRepository: IUserRepository,
		private readonly config: AppConfig,
	) {}

	public onApplicationBootstrap(): void {
		this.timer = setInterval(
			() => void this.run(),
			this.config.auth.refreshCleanupIntervalMs,
		);
		// unref: таймер не удерживает процесс при graceful shutdown
		this.timer.unref();
	}

	public onModuleDestroy(): void {
		if (this.timer) clearInterval(this.timer);
	}

	private async run(): Promise<void> {
		if (this.running) return; // не накладываем запуски, если предыдущий ещё идёт
		this.running = true;
		try {
			const removed = await this.userRepository.deleteExpiredRefreshTokens(new Date());
			if (removed > 0)
				this.logger.log(`Удалено просроченных refresh-токенов: ${removed}`);
		} catch (error) {
			// Ошибка фоновой задачи не должна стать unhandledRejection
			this.logger.warn('Очистка refresh-токенов не удалась: ' + (error as Error).message);
		} finally {
			this.running = false;
		}
	}
}
