import { Global, Logger, Module } from '@nestjs/common';

import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

import { AppConfig } from '@shared/config/app-config.service';

import { PG_POOL } from './database.constants';
import { PrismaService } from './prisma.service';

const APPLICATION_NAME = 'ngalg-api'; // виден в pg_stat_activity — упрощает диагностику

@Global()
@Module({
	providers: [
		{
			// Пул — отдельный провайдер: его нужно явно закрыть при shutdown,
			// а $disconnect() Prisma не завершает внешний pg.Pool
			provide: PG_POOL,
			useFactory: (config: AppConfig): Pool => {
				const logger = new Logger('PgPool');
				const db = config.database;
				const pool = new Pool({
					connectionString: db.url,
					max: db.poolMax,
					idleTimeoutMillis: db.idleTimeoutMs,
					connectionTimeoutMillis: db.connectionTimeoutMs,
					statement_timeout: db.statementTimeoutMs,
					application_name: APPLICATION_NAME,
				});
				// КРИТИЧНО: без обработчика ошибка idle-клиента (рестарт БД, обрыв сети)
				// всплывает как 'error' event без слушателя → uncaughtException → падение процесса
				pool.on('error', (error: Error) => {
					logger.error('Ошибка idle-соединения PostgreSQL: ' + error.message);
				});
				return pool;
			},
			inject: [AppConfig],
		},
		{
			provide: PrismaService,
			useFactory: (pool: Pool): PrismaService =>
				new PrismaService(new PrismaPg(pool), pool),
			inject: [PG_POOL],
		},
	],
	exports: [PrismaService],
})
export class PrismaModule {}
