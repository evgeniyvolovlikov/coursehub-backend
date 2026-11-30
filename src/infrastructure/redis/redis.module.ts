import { Global, Inject, Logger, Module, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { Redis } from 'ioredis';

import { REDIS_CLIENT } from './redis.constants';

const ERROR_LOG_INTERVAL_MS = 30_000;

@Global()
@Module({
	providers: [
		{
			provide: REDIS_CLIENT,
			useFactory: (config: ConfigService): Redis => {
				const logger = new Logger('Redis');
				const client = new Redis(config.getOrThrow<string>('REDIS_URL'), {
					// Не копим команды в очереди при обрыве: запрос должен падать быстро, а не висеть
					enableOfflineQueue: false,
					maxRetriesPerRequest: 1,
					retryStrategy: (times: number): number => Math.min(times * 200, 5_000),
				});

				let lastLoggedAt = 0;
				client.on('error', (error: Error) => {
					const now = Date.now();
					if (now - lastLoggedAt >= ERROR_LOG_INTERVAL_MS) {
						lastLoggedAt = now;
						logger.error('Ошибка соединения с Redis: ' + error.message);
					}
				});
				return client;
			},
			inject: [ConfigService],
		},
	],
	exports: [REDIS_CLIENT],
})
export class RedisModule implements OnModuleDestroy {
	public constructor(@Inject(REDIS_CLIENT) private readonly client: Redis) {}

	public async onModuleDestroy(): Promise<void> {
		await this.client.quit().catch(() => undefined);
	}
}
