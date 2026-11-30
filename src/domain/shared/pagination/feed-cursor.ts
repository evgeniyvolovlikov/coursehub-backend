/**
 * Курсорная пагинация лент (комментарии, уведомления, отзывы): порядок (createdAt, id),
 * id разводит записи одной миллисекунды. Общий для доменов — каждый домен сам решает,
 * какую ошибку бросить на повреждённый курсор.
 */
export interface FeedCursor {
	createdAt: Date;
	id: string;
}

/** Больше за один запрос не отдаём ни в одной ленте */
export const FEED_MAX_PAGE_SIZE = 50;

const CURSOR_PATTERN =
	/^(\d{1,15})_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/** Для клиента — непрозрачная строка «мс-эпохи_id»: без кодирования и безопасна в URL */
export function encodeFeedCursor(item: { createdAt: Date; id: string }): string {
	return `${item.createdAt.getTime()}_${item.id}`;
}

/** null — с начала ленты; мусор — ошибка, которую передал домен (обычно 400) */
export function decodeFeedCursor(
	raw: string | undefined,
	invalid: () => Error,
): FeedCursor | null {
	if (raw === undefined || raw === '') return null;
	const match = CURSOR_PATTERN.exec(raw);
	const createdAt = new Date(Number(match?.[1]));
	if (!match?.[2] || Number.isNaN(createdAt.getTime())) throw invalid();
	return { createdAt, id: match[2] };
}

/** Запрошенный размер страницы в пределах 1..max */
export function clampPageSize(
	requested: number | undefined,
	fallback: number,
	max: number = FEED_MAX_PAGE_SIZE,
): number {
	if (requested === undefined || !Number.isInteger(requested)) return fallback;
	return Math.min(Math.max(requested, 1), max);
}

/**
 * Страница из выборки на один элемент больше запрошенного: лишний элемент — признак
 * «есть ещё», курсор — последний показанный.
 */
export function toPage<T>(
	fetched: readonly T[],
	take: number,
	cursorOf: (item: T) => string,
): { items: T[]; nextCursor: string | null } {
	const items = fetched.slice(0, take);
	const last = items.at(-1);
	return {
		items,
		nextCursor: fetched.length > take && last !== undefined ? cursorOf(last) : null,
	};
}
