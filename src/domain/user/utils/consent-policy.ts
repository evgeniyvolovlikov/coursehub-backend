/**
 * Согласие на обработку персональных данных (ст. 9 152-ФЗ, с 01.09.2025 — отдельным
 * документом). Текст документа живёт на сайте (/legal/consent), его редакция — дата
 * в формате ГГГГ-ММ-ДД (LEGAL_VERSION фронтенда). Сервер хранит, какую редакцию
 * принял пользователь, — это доказательство согласия при проверке.
 */
export type ConsentKind = 'PERSONAL_DATA';

const VERSION_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Редакция — реальная дата ГГГГ-ММ-ДД (2026-02-30 не пройдёт) */
export function isConsentVersion(value: unknown): value is string {
	if (typeof value !== 'string') return false;
	const match = VERSION_PATTERN.exec(value);
	if (!match) return false;
	// Number(undefined) = NaN: без групп дата невалидна и сравнения ниже вернут false
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const date = new Date(Date.UTC(year, month - 1, day));
	return (
		date.getUTCFullYear() === year &&
		date.getUTCMonth() === month - 1 &&
		date.getUTCDate() === day
	);
}
