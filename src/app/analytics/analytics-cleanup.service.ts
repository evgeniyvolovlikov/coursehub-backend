import {
	Injectable,
	Logger,
	type OnApplicationBootstrap,
	type OnModuleDestroy,
} from '@nestjs/common';

import { PurgeOldEventsUseCase } from '@domain/analytics/use-cases/analytics.use-cases';

const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
/** Первая очистка — вскоре после старта: при деплоях чаще раза в сутки суточный таймер не дотикал бы */
const FIRST_RUN_DELAY_MS = 60 * 1000;

/**
 * Раз в сутки удаляет сырые события старше 180 дней — по образцу
 * RefreshTokenCleanupService. Запуск в нескольких инстансах безопасен: DELETE идемпотентен.
 */
@Injectable()
export class AnalyticsCleanupService implements OnApplicationBootstrap, OnModuleDestroy {
	private readonly logger = new Logger(AnalyticsCleanupService.name);
	private timer?: NodeJS.Timeout;
	private firstRun?: NodeJS.Timeout;
	private running = false;

	public constructor(private readonly purge: PurgeOldEventsUseCase) {}

	public onApplicationBootstrap(): void {
		const firstRun = setTimeout(() => void this.run(), FIRST_RUN_DELAY_MS);
		const timer = setInterval(() => void this.run(), CLEANUP_INTERVAL_MS);
		// unref: таймеры не удерживают процесс при graceful shutdown
		firstRun.unref();
		timer.unref();
		this.firstRun = firstRun;
		this.timer = timer;
	}

	public onModuleDestroy(): void {
		if (this.firstRun) clearTimeout(this.firstRun);
		if (this.timer) clearInterval(this.timer);
	}

	private async run(): Promise<void> {
		if (this.running) return;
		this.running = true;
		try {
			const removed = await this.purge.execute();
			if (removed > 0) this.logger.log(`Удалено старых событий аналитики: ${removed}`);
		} catch (error) {
			this.logger.warn('Очистка аналитики не удалась: ' + (error as Error).message);
		} finally {
			this.running = false;
		}
	}
}
