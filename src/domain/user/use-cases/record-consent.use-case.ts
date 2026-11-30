import type { DomainLogger } from '@domain/shared/logger.port';

import type { IUserRepository } from '../repositories/user.repository.interface';
import { type ConsentKind, isConsentVersion } from '../utils/consent-policy';
import type { SessionMeta } from './issue-session.use-case';

export interface RecordConsentInput {
	userId: string;
	kind: ConsentKind;
	/** Редакция документа, которую пользователь видел (из cookie входа); может отсутствовать */
	version: unknown;
	meta: SessionMeta;
}

/**
 * Записать согласие после входа. Кнопки входа на сайте неактивны, пока не отмечено
 * согласие, поэтому редакция приходит всегда; её нет только при входе в обход сайта
 * (ручной запрос к /api/auth/<провайдер>) или если cookie истекла за время на экране
 * провайдера — такой вход не блокируется, а логируется: согласие могло быть дано раньше.
 * Идемпотентно: повторный вход с той же редакцией строку не дублирует.
 * @returns true — записана новая строка
 */
export class RecordConsentUseCase {
	public constructor(
		private readonly userRepository: IUserRepository,
		private readonly logger: DomainLogger,
	) {}

	public async execute(input: RecordConsentInput): Promise<boolean> {
		if (!isConsentVersion(input.version)) {
			this.logger.warn('Login without consent version', {
				userId: input.userId,
				kind: input.kind,
			});
			return false;
		}
		return this.userRepository.recordConsent({
			userId: input.userId,
			kind: input.kind,
			version: input.version,
			ip: input.meta.ip ?? null,
			userAgent: input.meta.userAgent ?? null,
		});
	}
}
