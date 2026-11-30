import { randomBytes } from 'node:crypto';

import type {
	CertificateActor,
	CertificateBlockReason,
	CertificateRecipient,
	CertificateRecord,
	CertificateView,
} from '../entities/certificate.entity';

/**
 * Алфавит кода без похожих символов: нет 0/O, 1/I/L. 31 символ × 12 позиций —
 * ≈ 2^59 вариантов: коды не угадать перебором, а коллизия почти невероятна.
 * Тот же набор зашит в CHECK таблицы certificates.
 */
export const CERTIFICATE_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ALPHABET = CERTIFICATE_CODE_ALPHABET;
export const CERTIFICATE_CODE_GROUPS = 3;
export const CERTIFICATE_CODE_GROUP_LENGTH = 4;
/** Попыток подобрать свободный код до ошибки */
export const CERTIFICATE_CODE_ATTEMPTS = 5;
/** Длина имени на сертификате — та же граница, что CHECK в БД */
export const RECIPIENT_NAME_MAX = 120;

const CODE_PATTERN = new RegExp(
	`^[${ALPHABET}]{${CERTIFICATE_CODE_GROUP_LENGTH}}` +
		`(?:-[${ALPHABET}]{${CERTIFICATE_CODE_GROUP_LENGTH}}){${CERTIFICATE_CODE_GROUPS - 1}}$`,
);

/** Источник случайных байтов: в проде — node:crypto, в тестах — детерминированный */
export type RandomBytes = (length: number) => Uint8Array;

export const secureRandomBytes: RandomBytes = (length) => new Uint8Array(randomBytes(length));

/** XXXX-XXXX-XXXX. Байт % 31 чуть чаще даёт первые 8 символов — для кода проверки это неважно */
export function generateCertificateCode(random: RandomBytes = secureRandomBytes): string {
	const length = CERTIFICATE_CODE_GROUPS * CERTIFICATE_CODE_GROUP_LENGTH;
	const chars = Array.from(random(length), (byte) => ALPHABET.charAt(byte % ALPHABET.length));
	const groups: string[] = [];
	for (let i = 0; i < length; i += CERTIFICATE_CODE_GROUP_LENGTH) {
		groups.push(chars.slice(i, i + CERTIFICATE_CODE_GROUP_LENGTH).join(''));
	}
	return groups.join('-');
}

/**
 * Код из ссылки или ввода: регистр и дефисы не важны («abcd efgh…» тоже найдётся).
 * null — заведомо не код: в БД не ходим.
 */
export function normalizeCertificateCode(raw: string): string | null {
	const compact = raw.toUpperCase().replace(/[\s-]/g, '');
	const length = CERTIFICATE_CODE_GROUPS * CERTIFICATE_CODE_GROUP_LENGTH;
	if (compact.length !== length) return null;
	const groups: string[] = [];
	for (let i = 0; i < length; i += CERTIFICATE_CODE_GROUP_LENGTH) {
		groups.push(compact.slice(i, i + CERTIFICATE_CODE_GROUP_LENGTH));
	}
	const code = groups.join('-');
	return CODE_PATTERN.test(code) ? code : null;
}

/** Курс без уроков не «пройден»: сертификат за пустой курс бессмыслен */
export function certificateBlockReason(
	actor: CertificateActor,
	completedLessons: number,
	totalLessons: number,
): CertificateBlockReason | null {
	if (actor.role === 'ADMIN') return 'ADMIN';
	if (totalLessons === 0 || completedLessons < totalLessons) return 'NOT_COMPLETED';
	return null;
}

/** «Имя Фамилия», если заполнены; иначе логин. Лишние пробелы схлопываются */
export function recipientDisplayName(recipient: CertificateRecipient): string {
	const fullName = [recipient.firstName, recipient.lastName]
		.map((part) => part?.trim() ?? '')
		.filter((part) => part.length > 0)
		.join(' ')
		.replace(/\s+/g, ' ');
	const name = fullName.length > 0 ? fullName : recipient.username.trim();
	return name.slice(0, RECIPIENT_NAME_MAX).trim();
}

export function toCertificateView({
	certificate,
	courseSlug,
}: CertificateRecord): CertificateView {
	return {
		code: certificate.code,
		recipientName: certificate.recipientName,
		courseTitle: certificate.courseTitle,
		courseSlug,
		lessonsCount: certificate.lessonsCount,
		issuedAt: certificate.issuedAt,
	};
}
