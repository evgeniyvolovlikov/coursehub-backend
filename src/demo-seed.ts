import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { randomBytes } from 'node:crypto';

import { AppModule } from '@app/app.module';
import { seedDemoCourses } from '@app/seed/demo-seeder';

import type { ICourseRepository } from '@domain/course/repositories/course.repository.interface';
import {
	COURSE_REPOSITORY_TOKEN,
	USER_REPOSITORY_TOKEN,
} from '@domain/shared/repository-tokens';
import type { IUserRepository } from '@domain/user/repositories/user.repository.interface';

const logger = new Logger('DemoSeed');

async function main(): Promise<void> {
	if (process.env['NODE_ENV'] !== 'development' && process.env['NODE_ENV'] !== 'test') {
		throw new Error('Demo seed разрешён только при NODE_ENV=development или test.');
	}

	const app = await NestFactory.createApplicationContext(AppModule, {
		logger: ['error', 'warn'],
	});
	try {
		const courses = app.get<ICourseRepository>(COURSE_REPOSITORY_TOKEN, { strict: false });
		const users = app.get<IUserRepository>(USER_REPOSITORY_TOKEN, { strict: false });
		const admin =
			(await users.findFirstAdmin()) ??
			(await users.create({
				role: 'ADMIN',
				profile: { username: 'admin_' + randomBytes(4).toString('hex') },
			}));
		console.info(await seedDemoCourses(courses, admin.id));
	} finally {
		await app.close();
	}
}

main()
	.then(() => process.exit(0))
	.catch((error: unknown) => {
		logger.error('Demo seed прерван', error instanceof Error ? error.stack : String(error));
		process.exit(1);
	});
