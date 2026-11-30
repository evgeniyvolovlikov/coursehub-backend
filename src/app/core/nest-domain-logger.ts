import { Injectable, Logger } from '@nestjs/common';

import type { DomainLogger, LogMeta } from '@domain/shared/logger.port';

/**
 * Адаптер порта DomainLogger на Nest Logger (→ pino). Domain пишет структурированные
 * события, не зная про Nest; в логах они попадают в тот же JSON-поток с request-id.
 */
@Injectable()
export class NestDomainLogger implements DomainLogger {
	private readonly logger = new Logger('Domain');

	public log(message: string, meta?: LogMeta): void {
		this.logger.log(meta ? { msg: message, ...meta } : message);
	}

	public warn(message: string, meta?: LogMeta): void {
		this.logger.warn(meta ? { msg: message, ...meta } : message);
	}
}
