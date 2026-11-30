import { InternalDomainError } from '@domain/shared/domain-exception';

// Рассинхрон enum в БД и коде — ошибка данных, отдаётся как 500 и уходит в Sentry
export class InvalidEnumException extends InternalDomainError {}
