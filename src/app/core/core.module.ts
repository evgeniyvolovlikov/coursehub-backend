import { Global, Module } from '@nestjs/common';

import { DOMAIN_LOGGER } from '@domain/shared/logger.port';

import { AppConfig } from '@shared/config/app-config.service';

import { NestDomainLogger } from './nest-domain-logger';

/**
 * Глобальные кросс-срезовые провайдеры: типизированный конфиг и адаптер логгера
 * для domain-слоя. Доступны во всех модулях без повторного импорта.
 */
@Global()
@Module({
	providers: [AppConfig, { provide: DOMAIN_LOGGER, useClass: NestDomainLogger }],
	exports: [AppConfig, DOMAIN_LOGGER],
})
export class CoreModule {}
