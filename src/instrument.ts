// Этот файл должен импортироваться ПЕРВЫМ в main.ts: Sentry инструментирует модули при загрузке.
import * as Sentry from '@sentry/node';

try {
	// В dev переменные лежат в .env; уже заданные в окружении (docker, CI) не перезаписываются
	process.loadEnvFile('.env');
} catch {
	// .env отсутствует — переменные приходят из окружения
}

const dsn = process.env['SENTRY_DSN'];
if (dsn) {
	Sentry.init({
		dsn,
		environment: process.env['NODE_ENV'] ?? 'development',
	});
}
