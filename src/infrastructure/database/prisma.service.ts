import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import type { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '@prisma/client';
import type { Pool } from 'pg';

// Узкий тип вместо (this as any): типизируем ровно то, что используем
interface LogEventSource {
	$on(event: 'error' | 'warn', callback: (event: Prisma.LogEvent) => void): void;
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
	private readonly logger = new Logger(PrismaService.name);

	public constructor(
		adapter: PrismaPg,
		private readonly pool: Pool,
	) {
		super({
			adapter,
			log: [
				{ emit: 'event', level: 'error' },
				{ emit: 'event', level: 'warn' },
			],
		});

		const events = this as unknown as LogEventSource;
		events.$on('error', (e) => this.logger.error(`Prisma error: ${e.message}`));
		events.$on('warn', (e) => this.logger.warn(`Prisma warning: ${e.message}`));
	}

	public async onModuleInit(): Promise<void> {
		// Fail-fast: если БД недоступна при старте, процесс падает, а не принимает трафик
		await this.$connect();
		this.logger.log('Connected to PostgreSQL');
	}

	public async onModuleDestroy(): Promise<void> {
		await this.$disconnect();
		await this.pool.end();
		this.logger.log('Disconnected from PostgreSQL');
	}
}
