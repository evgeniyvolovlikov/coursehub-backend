import {
	Injectable,
	Logger,
	type OnApplicationBootstrap,
	type OnModuleDestroy,
} from '@nestjs/common';

import {
	ListSendingCampaignsUseCase,
	ProcessCampaignStepUseCase,
} from '@domain/newsletter/use-cases/campaign.use-cases';

/** Раз в минуту ищем «осиротевшие» выпуски: инстанс, который их слал, мог упасть */
const SWEEP_INTERVAL_MS = 60_000;
/** Первая проверка — после старта, когда приложение уже принимает запросы */
const STARTUP_DELAY_MS = 5_000;

/**
 * Фоновая отправка выпусков в этом же процессе — без очередей и отдельного воркера.
 * Выпуск идёт шагами по 50 писем; между шагами аренда отпускается, поэтому при
 * нескольких инстансах выпуск подхватит любой, а одновременно слать будет только один.
 * Перезапуск сервера не теряет выпуск: курсор в БД, при старте он продолжается.
 */
@Injectable()
export class NewsletterCampaignRunner implements OnApplicationBootstrap, OnModuleDestroy {
	private readonly logger = new Logger(NewsletterCampaignRunner.name);
	private readonly active = new Set<string>();
	private sweepTimer?: NodeJS.Timeout;
	private startupTimer?: NodeJS.Timeout;
	private stopped = false;

	public constructor(
		private readonly step: ProcessCampaignStepUseCase,
		private readonly listSending: ListSendingCampaignsUseCase,
	) {}

	public onApplicationBootstrap(): void {
		const startup = setTimeout(() => void this.sweep(), STARTUP_DELAY_MS);
		const sweep = setInterval(() => void this.sweep(), SWEEP_INTERVAL_MS);
		// unref: таймеры не удерживают процесс при graceful shutdown
		startup.unref();
		sweep.unref();
		this.startupTimer = startup;
		this.sweepTimer = sweep;
	}

	public onModuleDestroy(): void {
		this.stopped = true;
		if (this.startupTimer) clearTimeout(this.startupTimer);
		if (this.sweepTimer) clearInterval(this.sweepTimer);
	}

	/** Запустить отправку выпуска в фоне (после создания или «Продолжить») */
	public kick(campaignId: string): void {
		if (this.stopped || this.active.has(campaignId)) return;
		this.active.add(campaignId);
		void this.drain(campaignId).finally(() => this.active.delete(campaignId));
	}

	private async drain(campaignId: string): Promise<void> {
		try {
			while (!this.stopped) {
				const result = await this.step.execute(campaignId);
				if (result === 'FINISHED') {
					this.logger.log(`Выпуск рассылки ${campaignId} отправлен`);
				} else if (result === 'FAILED') {
					this.logger.warn(
						`Выпуск рассылки ${campaignId} остановлен из-за ошибок отправки`,
					);
				}
				if (result !== 'SENT_BATCH') return;
			}
		} catch (error) {
			// Аренда истечёт сама; следующий обход (раз в минуту) продолжит выпуск
			this.logger.warn(
				`Шаг выпуска ${campaignId} не выполнен: ${(error as Error).message}`,
			);
		}
	}

	private async sweep(): Promise<void> {
		if (this.stopped) return;
		try {
			for (const id of await this.listSending.execute()) this.kick(id);
		} catch (error) {
			this.logger.warn(
				'Проверка выпусков рассылки не удалась: ' + (error as Error).message,
			);
		}
	}
}
