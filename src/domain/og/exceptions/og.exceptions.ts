import { NotFoundDomainError } from '@domain/shared/domain-exception';

/** Скрытое (неопубликованное) и несуществующее — один и тот же 404 */
export class OgTargetNotFoundException extends NotFoundDomainError {
	public constructor(kind: string, id: string) {
		super(`Превью для ${kind} "${id.slice(0, 64)}" не найдено.`);
	}
}
