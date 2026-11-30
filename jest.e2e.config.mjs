// E2E API: настоящее приложение NestJS + PostgreSQL + Redis, запросы через supertest.
// Нужна база с применёнными миграциями и seed (см. job «E2E API» в .github/workflows/ci.yml).
//
// Запуск — с NODE_OPTIONS=--experimental-vm-modules (скрипт test:e2e): часть зависимостей
// приложения публикуется только как ES-модули, и без флага Jest не может их подгрузить.
import base from './jest.config.mjs';

/** @type {import('jest').Config} */
export default {
	...base,
	testMatch: ['<rootDir>/test/**/*.e2e-spec.ts'],
	// Тесты делят одну базу: последовательно, без гонок
	maxWorkers: 1,
	testTimeout: 30_000,
	collectCoverage: false,
};
