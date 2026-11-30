import { Logger } from '@nestjs/common';

import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';

import { rateLimited } from '@shared/utils/rate-limited.util';

// Тип записи берём из самого метода: @nestjs/throttler не экспортирует ThrottlerStorageRecord
type ThrottlerRecord = Awaited<ReturnType<ThrottlerStorageRedisService['increment']>>;

/**
 * Если Redis недоступен, лимитирование временно отключается, а запросы продолжают обслуживаться.
 * Иначе падение Redis превращало бы каждый запрос в 500.
 * Лог ограничен по частоте: при падении Redis иначе пишется warn на КАЖДЫЙ запрос.
 */
export class FailOpenThrottlerStorage extends ThrottlerStorageRedisService {
	private readonly failOpenLogger = new Logger('Throttler');
	private readonly warn = rateLimited((message: string) => this.failOpenLogger.warn(message));

	public override async increment(
		...args: Parameters<ThrottlerStorageRedisService['increment']>
	): Promise<ThrottlerRecord> {
		try {
			return await super.increment(...args);
		} catch (error) {
			this.warn('Redis недоступен, лимитирование пропущено: ' + (error as Error).message);
			return {
				totalHits: 0,
				timeToExpire: 0,
				isBlocked: false,
				timeToBlockExpire: 0,
			} as ThrottlerRecord;
		}
	}
}
