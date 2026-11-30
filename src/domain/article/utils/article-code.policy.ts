import {
	ARTICLE_KIND_NUMBER_MAX,
	ARTICLE_KIND_NUMBER_MIN,
	type ArticleCode,
	type ArticleKind,
	isValidArticleKindNumber,
} from '@domain/shared/curriculum';

import { InvalidArticleCodeException } from '../exceptions/invalid-article-code.exception';

export interface ArticleCodeFields {
	kind: ArticleKind | null;
	kindNumber: number | null;
}

/** Поля кода из запроса: undefined — «не менять», null — «убрать код» */
export interface ArticleCodePatch {
	kind?: ArticleKind | null;
	kindNumber?: number | null;
}

/**
 * Итоговый код статьи после записи: патч накладывается на текущие значения
 * (при создании current = null). Код задаётся парой целиком или отсутствует.
 * @throws InvalidArticleCodeException — задано только одно поле или номер вне 1..99
 */
export function resolveArticleCode(
	current: ArticleCodeFields | null,
	patch: ArticleCodePatch,
): ArticleCodeFields {
	const kind = patch.kind !== undefined ? patch.kind : (current?.kind ?? null);
	const kindNumber =
		patch.kindNumber !== undefined ? patch.kindNumber : (current?.kindNumber ?? null);

	if ((kind === null) !== (kindNumber === null)) {
		throw new InvalidArticleCodeException(
			'тип (kind) и номер (kindNumber) задаются вместе; чтобы убрать код, передайте null в оба поля.',
		);
	}
	if (kindNumber !== null && !isValidArticleKindNumber(kindNumber)) {
		throw new InvalidArticleCodeException(
			`номер должен быть целым от ${ARTICLE_KIND_NUMBER_MIN} до ${ARTICLE_KIND_NUMBER_MAX}.`,
		);
	}

	return { kind, kindNumber };
}

/** Код как пара для поиска, null — статья без кода */
export function toArticleCode(fields: ArticleCodeFields): ArticleCode | null {
	return fields.kind !== null && fields.kindNumber !== null
		? { kind: fields.kind, kindNumber: fields.kindNumber }
		: null;
}

export function isSameArticleCode(a: ArticleCodeFields, b: ArticleCodeFields): boolean {
	return a.kind === b.kind && a.kindNumber === b.kindNumber;
}
