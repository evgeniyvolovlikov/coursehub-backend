// .mjs, а не .ts: конфиг на TypeScript потребовал бы ts-node только ради Jest
/** @type {import('jest').Config} */
export default {
	rootDir: '.',
	testEnvironment: 'node',
	testMatch: ['<rootDir>/src/**/*.spec.ts'],
	// Покрытие считается по всему src, кроме точек входа и тестовых данных
	collectCoverageFrom: [
		'src/**/*.ts',
		'!src/**/*.spec.ts',
		'!src/**/__fixtures__/**',
		'!src/main.ts',
		'!src/instrument.ts',
	],
	coverageReporters: ['text-summary', 'lcov'],
	// Порог — «не ниже текущего»: CI упадёт, если покрытие просядет. Сейчас unit-тесты
	// покрывают доменную логику; контроллеры и репозитории проверяет E2E API (test/)
	coverageThreshold: {
		global: { statements: 40, branches: 38, functions: 30, lines: 40 },
	},
	// Декораторы class-validator / class-transformer читают Reflect.getMetadata. В приложении
	// reflect-metadata подгружает @nestjs/core, а спеки DTO и env.validation Nest не импортируют
	setupFiles: ['reflect-metadata'],
	// Тот же компилятор, что у nest build (swc): тесты не расходятся со сборкой
	transform: {
		'^.+\\.ts$': [
			'@swc/jest',
			{
				jsc: {
					parser: { syntax: 'typescript', decorators: true },
					transform: { legacyDecorator: true, decoratorMetadata: true },
					target: 'es2022',
				},
				module: { type: 'commonjs' },
			},
		],
	},
	// Зеркало paths из tsconfig.json
	moduleNameMapper: {
		'^@app/(.*)$': '<rootDir>/src/app/$1',
		'^@domain/(.*)$': '<rootDir>/src/domain/$1',
		'^@infrastructure/(.*)$': '<rootDir>/src/infrastructure/$1',
		'^@shared/(.*)$': '<rootDir>/src/shared/$1',
	},
	clearMocks: true,
};
