import eslint from '@eslint/js';
import eslintConfigPrettier from 'eslint-config-prettier';
import prettierConfig from 'eslint-config-prettier';
import boundaries from 'eslint-plugin-boundaries';
import tseslint from 'typescript-eslint';

export default tseslint.config(
	{
		ignores: ['dist/**', 'node_modules/**', '*.config.ts'],
	},
	{
		plugins: {
			boundaries,
		},
		settings: {
			'boundaries/elements': [
				{ type: 'app', pattern: 'src/app/**/*' },
				{ type: 'infrastructure', pattern: 'src/infrastructure/:slice/**/*' },
				{ type: 'domain', pattern: 'src/domain/:slice/**/*' },
				{ type: 'shared', pattern: 'src/shared/**/*' },
				{ type: 'root', pattern: 'src/*.ts', mode: 'full' },
			],
		},
		rules: {
			'boundaries/dependencies': [
				'error',
				{
					default: 'allow',
					message: '${file.type} не может импортировать ${dependency.type}',
					rules: [
						{
							from: ['shared'],
							disallow: ['app', 'infrastructure', 'domain'],
						},
						{
							from: ['domain'],
							disallow: ['app', 'infrastructure'],
						},
						{
							from: ['infrastructure'],
							disallow: ['app'],
						},
						{
							from: ['domain'],
							disallow: [['domain', { slice: '!${from.slice}' }]],
							message:
								'Запрещен прямой импорт из соседнего домена: ${file.slice} -> ${dependency.slice}. Используй DI или shared.',
						},
						{
							from: ['infrastructure'],
							disallow: [['infrastructure', { slice: '!${from.slice}' }]],
							message:
								'Запрещен прямой импорт из соседней инфраструктуры: ${file.slice} -> ${dependency.slice}.',
						},
					],
				},
			],
		},
	},
	{
		files: ['src/domain/**/*.ts'],
		rules: {
			'no-restricted-imports': [
				'error',
				{
					patterns: [
						{
							group: ['@nestjs/*', '@prisma/*', '@app/*', '@infrastructure/*'],
							message:
								'Domain не зависит от фреймворка/ORM: используйте порты и доменные ошибки.',
						},
					],
				},
			],
		},
	},
	{
		files: ['**/*.ts'],
		extends: [
			eslint.configs.recommended,
			...tseslint.configs.recommended,
			...tseslint.configs.stylistic,
			prettierConfig,
		],
		rules: {
			'no-console': ['warn', { allow: ['warn', 'error', 'info'] }],
			'@typescript-eslint/no-explicit-any': 'error',
			'@typescript-eslint/no-non-null-assertion': 'error',
			'@typescript-eslint/no-unused-vars': [
				'error',
				{ argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
			],
			'@typescript-eslint/explicit-member-accessibility': [
				'error',
				{ accessibility: 'explicit' },
			],
			'@typescript-eslint/explicit-function-return-type': [
				'error',
				{ allowExpressions: true, allowTypedFunctionExpressions: true },
			],
			'@typescript-eslint/no-empty-function': [
				'error',
				{ allow: ['private-constructors'] },
			],
		},
	},
	eslintConfigPrettier,
);
