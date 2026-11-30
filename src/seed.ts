// Точка входа seed: `pnpm db:seed` (наполнение и сверка) и `pnpm db:seed:check` (только сверка).
// Поднимает тот же AppModule без HTTP-сервера, поэтому seed пишет через те же репозитории,
// что и API: с валидацией конфигурации, Prisma-адаптером и сбросом кэша навигации в Redis.
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { existsSync } from 'node:fs';

import { AppModule } from '@app/app.module';
import {
	COURSE_CONTENT_PATH,
	CourseContentError,
	loadCourseContent,
} from '@app/seed/course-content';
import { SeedOptionsError, parseSeedOptions } from '@app/seed/seed-options';
import { formatCoverage, formatReconciliation, formatSeedReport } from '@app/seed/seed-report';
import { type SeedRepositories, SyllabusSeeder } from '@app/seed/syllabus-seeder';

import {
	ARTICLE_REPOSITORY_TOKEN,
	COURSE_REPOSITORY_TOKEN,
	CURRICULUM_REPOSITORY_TOKEN,
	USER_REPOSITORY_TOKEN,
} from '@domain/shared/repository-tokens';

const logger = new Logger('Seed');

// Отчёт — в stdout напрямую: уровни логгера Nest приглушены, чтобы не шуметь логами старта модулей
const print = (lines: readonly string[]): void => {
	for (const line of lines) console.info(line);
};

async function main(): Promise<number> {
	if (process.env['NODE_ENV'] !== 'development' && process.env['NODE_ENV'] !== 'test') {
		throw new Error(
			'Регрессионный seed разрешён только при NODE_ENV=development или test.',
		);
	}

	const options = parseSeedOptions(process.env, process.argv.slice(2));

	const app = await NestFactory.createApplicationContext(AppModule, {
		logger: ['error', 'warn'],
	});
	try {
		// strict: false — репозитории объявлены в модулях-срезах и наружу не экспортируются
		const repositories: SeedRepositories = {
			courses: app.get(COURSE_REPOSITORY_TOKEN, { strict: false }),
			articles: app.get(ARTICLE_REPOSITORY_TOKEN, { strict: false }),
			curriculum: app.get(CURRICULUM_REPOSITORY_TOKEN, { strict: false }),
			users: app.get(USER_REPOSITORY_TOKEN, { strict: false }),
		};
		// Стартовые тексты — только при наполнении: сверке они не нужны
		const content =
			options.mode === 'seed' && existsSync(COURSE_CONTENT_PATH)
				? loadCourseContent()
				: null;
		const seeder = new SyllabusSeeder(repositories, content);

		if (options.mode === 'check') {
			const reconciliation = await seeder.check(options.courseSlug);
			print([...formatCoverage(reconciliation), ...formatReconciliation(reconciliation)]);
			return reconciliation.problems.length === 0 ? 0 : 1;
		}

		const report = await seeder.seed(options);
		print(formatSeedReport(report));
		return report.reconciliation.problems.length === 0 && report.skipped.length === 0
			? 0
			: 1;
	} finally {
		await app.close();
	}
}

// Явный exit: скрипт не должен зависнуть на открытых дескрипторах (переподключение Redis,
// воркер pino-transport). Ненулевой код — CI и деплой должны видеть, что seed не прошёл.
main()
	.then((code) => process.exit(code))
	.catch((error: unknown) => {
		if (error instanceof SeedOptionsError || error instanceof CourseContentError) {
			logger.error(error.message);
		} else {
			logger.error('Seed прерван', error instanceof Error ? error.stack : String(error));
		}
		process.exit(1);
	});
