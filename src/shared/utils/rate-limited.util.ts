export const DEFAULT_LOG_INTERVAL_MS = 30_000;

/**
 * Обёртка, вызывающая fn не чаще раза в intervalMs. Нужна для логов fail-open
 * компонентов: при лежащем Redis ошибка случается на КАЖДОМ запросе и иначе
 * засыпала бы логи и счёт за их хранение. Раньше логика копировалась в 4 местах.
 */
export function rateLimited<A extends unknown[]>(
	fn: (...args: A) => void,
	intervalMs: number = DEFAULT_LOG_INTERVAL_MS,
): (...args: A) => void {
	let lastCalledAt = Number.NEGATIVE_INFINITY;
	return (...args: A): void => {
		const now = Date.now();
		if (now - lastCalledAt < intervalMs) return;
		lastCalledAt = now;
		fn(...args);
	};
}
