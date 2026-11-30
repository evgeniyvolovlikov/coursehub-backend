/**
 * Код статьи боковой панели: тип контента + номер внутри типа (Гл-08, Шп-01, Ал-17, Зд-20).
 *
 * В БД хранится не строка, а пара (kind, kindNumber) с уникальным индексом: строку
 * «Гл-8» / «ГЛ-08» / «Гл–08» записать невозможно, а код всегда форматируется одинаково.
 * Тот же код стоит в силлабусе в колонке «Статьи» — по нему сверяются оба документа.
 */

export type ArticleKind = 'GLOSSARY' | 'CHEATSHEET' | 'ALGORITHM' | 'INTERVIEW_TASK';

export const ARTICLE_KINDS: readonly ArticleKind[] = [
	'GLOSSARY',
	'CHEATSHEET',
	'ALGORITHM',
	'INTERVIEW_TASK',
];

/** Префиксы ровно как в «Плане статей» и колонке «Статьи» силлабуса */
export const ARTICLE_KIND_PREFIX: Readonly<Record<ArticleKind, string>> = {
	GLOSSARY: 'Гл',
	CHEATSHEET: 'Шп',
	ALGORITHM: 'Ал',
	INTERVIEW_TASK: 'Зд',
};

/** Номер внутри типа: 01…99 (формат кода — две цифры) */
export const ARTICLE_KIND_NUMBER_MIN = 1;
export const ARTICLE_KIND_NUMBER_MAX = 99;

export interface ArticleCode {
	kind: ArticleKind;
	kindNumber: number;
}

export function isValidArticleKindNumber(value: number): boolean {
	return (
		Number.isInteger(value) &&
		value >= ARTICLE_KIND_NUMBER_MIN &&
		value <= ARTICLE_KIND_NUMBER_MAX
	);
}

/** { GLOSSARY, 8 } → «Гл-08» */
export function formatArticleCode(code: ArticleCode): string {
	return `${ARTICLE_KIND_PREFIX[code.kind]}-${String(code.kindNumber).padStart(2, '0')}`;
}

// Нормализованный префикс (нижний регистр) → тип
const KIND_BY_PREFIX: ReadonlyMap<string, ArticleKind> = new Map(
	ARTICLE_KINDS.map((kind) => [ARTICLE_KIND_PREFIX[kind].toLowerCase(), kind]),
);

// Префикс из двух кириллических букв, необязательный разделитель (дефис, тире, пробел), 1–2 цифры
const CODE_PATTERN = /^([а-яё]{2})\s*[-‐‑‒–—]?\s*(\d{1,2})$/;

/**
 * Разбор кода из пользовательского ввода (поиск, импорт): «Гл-08», «гл08», «ГЛ 8», «Гл–8».
 * null — строка не является кодом статьи (это не ошибка: поиск идёт и по названию).
 */
export function parseArticleCode(raw: string): ArticleCode | null {
	const match = CODE_PATTERN.exec(raw.trim().toLowerCase());
	if (!match) return null;

	const [, prefix = '', digits = ''] = match;
	const kind = KIND_BY_PREFIX.get(prefix);
	const kindNumber = Number(digits);
	if (!kind || !isValidArticleKindNumber(kindNumber)) return null;

	return { kind, kindNumber };
}
