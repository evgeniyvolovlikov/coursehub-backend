// Sentry обязан инициализироваться ДО загрузки http/express/pg, иначе авто-инструментация
// их не перехватит. Раньше './instrument' импортировался после AppModule (и сортировщик импортов
// всё равно поставил бы его после './app/...'). Теперь main.ts — это side-effect импорт
// и ЛЕНИВАЯ загрузка приложения: порядок гарантирован и не зависит от prettier-плагина.
// Расширение .js обязательно для dynamic import в режиме NodeNext.
import './instrument';

import('./bootstrap.js')
	.then(({ bootstrap }) => bootstrap())
	.catch((error: unknown) => {
		// Ошибка старта (невалидный .env, БД недоступна) — процесс должен упасть с ненулевым кодом,
		// чтобы оркестратор/деплой это увидел, а не висел в полуживом состоянии.
		console.error('Fatal: application failed to start', error);
		process.exit(1);
	});
