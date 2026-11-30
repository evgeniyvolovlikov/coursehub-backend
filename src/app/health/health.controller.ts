import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';

import type { Redis } from 'ioredis';

import { Public } from '@app/auth/decorators/public.decorator';

import { PrismaService } from '@infrastructure/database/prisma.service';
import { REDIS_CLIENT } from '@infrastructure/redis/redis.constants';

import { withTimeout } from '@shared/utils/with-timeout.util';

const PROBE_TIMEOUT_MS = 2_000;

type ProbeState = 'up' | 'down';

@ApiTags('Health')
@Public()
// Пробы оркестратора/балансировщика не должны съедать лимит и получать 429
@SkipThrottle()
@Controller('health')
export class HealthController {
	public constructor(
		private readonly prisma: PrismaService,
		@Inject(REDIS_CLIENT) private readonly redis: Redis,
	) {}

	@Get()
	@ApiOperation({
		summary: 'Liveness',
		description: 'Процесс жив (без проверки зависимостей)',
	})
	@ApiOkResponse({ description: 'Server is alive' })
	public check(): { status: string; timestamp: string } {
		return { status: 'ok', timestamp: new Date().toISOString() };
	}

	@Get('ready')
	@ApiOperation({
		summary: 'Readiness',
		description:
			'БД обязательна; Redis необязателен (при падении лимиты отключаются → degraded)',
	})
	@ApiOkResponse({ description: 'Приложение готово принимать трафик' })
	public async ready(): Promise<{
		status: 'ok' | 'degraded';
		checks: { database: ProbeState; redis: ProbeState };
		timestamp: string;
	}> {
		const [database, redis] = await Promise.all([
			// Tagged template вместо $queryRawUnsafe: Unsafe-API не должен появляться в кодовой базе вовсе
			this.probe(() => this.prisma.$queryRaw`SELECT 1`),
			this.probe(() => this.redis.ping()),
		]);

		if (!database) {
			throw new ServiceUnavailableException('База данных недоступна');
		}

		return {
			status: redis ? 'ok' : 'degraded',
			checks: { database: 'up', redis: redis ? 'up' : 'down' },
			timestamp: new Date().toISOString(),
		};
	}

	private async probe(check: () => Promise<unknown>): Promise<boolean> {
		try {
			await withTimeout(check(), PROBE_TIMEOUT_MS, 'health probe');
			return true;
		} catch {
			return false;
		}
	}
}
