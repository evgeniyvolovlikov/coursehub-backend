/// <reference types="node" />
// Конфиг Prisma CLI (migrate, generate, studio). Рантайм приложения берёт DATABASE_URL
// из AppConfig, а не отсюда.
//
// .env здесь НЕ загружается: локально его подставляют скрипты package.json
// (dotenv -e .env -- prisma …), в Docker и CI переменная приходит из окружения,
// preflight передаёт адрес временной базы явно. Так адрес базы задаёт тот, кто
// запускает команду, и никакой файл не может его молча подменить.
import { defineConfig } from 'prisma/config';

export default defineConfig({
	schema: 'prisma/schema.prisma',
	migrations: { path: 'prisma/migrations' },
	// '' вместо ошибки: `prisma generate` в Dockerfile работает без базы и без адреса
	datasource: { url: process.env['DATABASE_URL'] ?? '' },
});
