// Порт логирования для domain-слоя: use-case'ы больше не импортируют Logger из @nestjs/common
export type LogMeta = Record<string, unknown>;

export interface DomainLogger {
	log(message: string, meta?: LogMeta): void;
	warn(message: string, meta?: LogMeta): void;
}

export const DOMAIN_LOGGER = Symbol('DomainLogger');
