export class TimeoutError extends Error {
	public constructor(label: string, ms: number) {
		super(`${label} timed out after ${ms}ms`);
		this.name = 'TimeoutError';
	}
}

/**
 * Ограничивает ожидание промиса. Сам промис не отменяется — функция лишь перестаёт
 * его ждать, поэтому использовать для идемпотентных/безопасных операций (GET, PING).
 * Общая реализация вместо копий в health-контроллере и Redis-кэшах.
 */
export async function withTimeout<T>(
	promise: Promise<T>,
	ms: number,
	label = 'operation',
): Promise<T> {
	let timer: NodeJS.Timeout | undefined;
	const timeout = new Promise<never>((_resolve, reject) => {
		timer = setTimeout(() => reject(new TimeoutError(label, ms)), ms);
	});
	try {
		return await Promise.race([promise, timeout]);
	} finally {
		if (timer) clearTimeout(timer);
	}
}
