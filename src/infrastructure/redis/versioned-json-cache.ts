import { Logger } from '@nestjs/common';

import type { Redis } from 'ioredis';

import { rateLimited } from '@shared/utils/rate-limited.util';
import { withTimeout } from '@shared/utils/with-timeout.util';

export interface VersionedJsonCacheOptions {
	/** Префикс ключей: `${namespace}:version`, `${namespace}:${key}:v${version}` */
	namespace: string;
	/** 0 — кэш выключен, всегда идём в источник */
	ttlMs: number;
	/** Таймаут одной операции Redis: медленный Redis не должен тормозить ответ */
	opTimeoutMs: number;
}

const INITIAL_VERSION = '0';

/**
 * Read-through JSON-кэш с инвалидацией через счётчик версии.
 *
 * Почему версия, а не DEL ключа: при DEL возможна гонка «читатель прочитал из БД
 * старые данные → писатель обновил БД и удалил ключ → читатель записал старое в кэш»,
 * и устаревшее дерево живёт до TTL. С версией писатель делает INCR, и запоздалая запись
 * читателя попадает в ключ старой версии, который больше никто не читает.
 *
 * Свойства:
 *  - fail-open: любая ошибка/таймаут Redis → данные из источника, ответ не ломается;
 *  - single-flight: одновременные промахи в одном процессе делают один запрос к БД;
 *  - TTL — страховка на случай, если INCR не дошёл (Redis лежал в момент записи).
 *
 * Ограничение: значение проходит через JSON — Date превратится в строку.
 * Подходит для DTO-подобных структур (дерево навигации), не для сущностей с датами.
 */
export class VersionedJsonCache {
	private readonly logger = new Logger('Cache');
	private readonly inFlight = new Map<string, Promise<unknown>>();
	private readonly warn = rateLimited((message: string) => this.logger.warn(message));

	public constructor(
		private readonly redis: Redis,
		private readonly options: VersionedJsonCacheOptions,
	) {}

	public async getOrLoad<T>(key: string, loader: () => Promise<T>): Promise<T> {
		if (this.options.ttlMs <= 0) return loader();

		const pending = this.inFlight.get(key) as Promise<T> | undefined;
		if (pending) return pending;

		const load = this.readThrough(key, loader).finally(() => {
			// Удаляем только свой промис: после invalidate() здесь мог появиться новый
			if (this.inFlight.get(key) === load) this.inFlight.delete(key);
		});
		this.inFlight.set(key, load);
		return load;
	}

	/** Вызывать ПОСЛЕ успешной записи в БД */
	public async invalidate(): Promise<void> {
		// Запросы, стартовавшие до записи, не должны раздавать старые данные новым читателям
		this.inFlight.clear();
		if (this.options.ttlMs <= 0) return;
		await this.attempt('INCR', () => this.redis.incr(this.versionKey()));
	}

	private async readThrough<T>(key: string, loader: () => Promise<T>): Promise<T> {
		const version = await this.attempt('GET version', () =>
			this.redis.get(this.versionKey()),
		);
		if (version === undefined) return loader(); // Redis недоступен — работаем напрямую с БД

		const dataKey = `${this.options.namespace}:${key}:v${version ?? INITIAL_VERSION}`;
		const cached = await this.attempt('GET', () => this.redis.get(dataKey));
		if (typeof cached === 'string') {
			const parsed = this.parse<T>(cached);
			if (parsed !== undefined) return parsed;
		}

		const value = await loader();
		// Запись не блокирует ответ; ошибки уже обработаны внутри attempt
		void this.attempt('SET', () =>
			this.redis.set(dataKey, JSON.stringify(value), 'PX', this.options.ttlMs),
		);
		return value;
	}

	private parse<T>(raw: string): T | undefined {
		try {
			return JSON.parse(raw) as T;
		} catch {
			return undefined; // битое значение — перечитаем из источника и перезапишем
		}
	}

	private versionKey(): string {
		return `${this.options.namespace}:version`;
	}

	/** Выполняет операцию с таймаутом; при любой ошибке возвращает undefined */
	private async attempt<R>(operation: string, run: () => Promise<R>): Promise<R | undefined> {
		try {
			return await withTimeout(run(), this.options.opTimeoutMs, operation);
		} catch (error) {
			// При лежащем Redis ошибка на каждом запросе засыпала бы логи — не чаще раза в 30 с
			this.warn(
				`Кэш "${this.options.namespace}" недоступен (${operation}), данные берутся из БД: ` +
					(error instanceof Error ? error.message : String(error)),
			);
			return undefined;
		}
	}
}
