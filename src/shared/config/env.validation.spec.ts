import { validate } from './env.validation';

const YANDEX = {
	YANDEX_CLIENT_ID: 'ya-id',
	YANDEX_CLIENT_SECRET: 'ya-secret',
	YANDEX_CALLBACK_URL: 'https://example.com/api/auth/yandex/callback',
};

const GITHUB = {
	GITHUB_CLIENT_ID: 'gh-id',
	GITHUB_CLIENT_SECRET: 'gh-secret',
	GITHUB_CALLBACK_URL: 'http://localhost:3000/api/auth/github/callback',
};

const base = {
	CLIENT_URL: 'http://localhost:4200',
	DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
	REDIS_URL: 'redis://localhost:6379',
	JWT_SECRET: 'dev-secret',
};

const production = {
	...base,
	NODE_ENV: 'production',
	CLIENT_URL: 'https://example.com',
	JWT_SECRET: 'x'.repeat(48),
};

describe('env.validation: вход', () => {
	it('разработка: GitHub без Яндекса допустим', () => {
		expect(() => validate({ ...base, ...GITHUB })).not.toThrow();
	});

	it('разработка: только Яндекс — тоже', () => {
		expect(() => validate({ ...base, ...YANDEX })).not.toThrow();
	});

	it('без единого способа входа сервер не стартует', () => {
		expect(() => validate(base)).toThrow(/ни один способ входа/);
	});

	it('демонстрационная покупка выключена по умолчанию и запрещена в production', () => {
		expect(validate({ ...base, ...YANDEX }).DEMO_PURCHASE_ENABLED).toBe('false');
		const demo = { ...YANDEX, DEMO_PURCHASE_ENABLED: 'true' };
		expect(validate({ ...base, ...demo }).DEMO_PURCHASE_ENABLED).toBe('true');
		expect(() => validate({ ...production, ...demo })).toThrow(/DEMO_PURCHASE_ENABLED/);
	});

	it('production: только Яндекс ID — ок', () => {
		expect(() => validate({ ...production, ...YANDEX })).not.toThrow();
	});

	it('production: GitHub запрещён (149-ФЗ)', () => {
		expect(() => validate({ ...production, ...YANDEX, ...GITHUB })).toThrow(/149-ФЗ/);
	});

	it('production: Google запрещён (149-ФЗ)', () => {
		expect(() =>
			validate({
				...production,
				...YANDEX,
				GOOGLE_CLIENT_ID: 'g-id',
				GOOGLE_CLIENT_SECRET: 'g-secret',
				GOOGLE_CALLBACK_URL: 'https://example.com/api/auth/google/callback',
			}),
		).toThrow(/149-ФЗ/);
	});

	it('production: без Яндекс ID сервер не стартует', () => {
		expect(() => validate(production)).toThrow(/YANDEX_CLIENT_ID: в production обязателен/);
	});

	it('секрет GitHub без ID — ошибка конфигурации', () => {
		expect(() => validate({ ...base, ...YANDEX, GITHUB_CLIENT_SECRET: 'orphan' })).toThrow(
			/GITHUB_CLIENT_SECRET задан без GITHUB_CLIENT_ID/,
		);
	});
});

describe('env.validation: функции, выключенные на старте', () => {
	const flags = [
		'NEWSLETTER_ENABLED',
		'CERTIFICATES_ENABLED',
		'REVIEWS_ENABLED',
		'COMMENTS_ENABLED',
		'SUPPORT_ENABLED',
	] as const;

	it('по умолчанию все выключены', () => {
		const config = validate({ ...base, ...YANDEX });
		for (const flag of flags) expect(config[flag]).toBe('false');
	});

	it.each(flags)('%s принимает только true/false', (flag) => {
		expect(validate({ ...base, ...YANDEX, [flag]: 'true' })[flag]).toBe('true');
		expect(() => validate({ ...base, ...YANDEX, [flag]: 'yes' })).toThrow(flag);
	});
});

describe('env.validation: необязательный адрес поддержки', () => {
	it.each(['false', 'true'])('SUPPORT_ENABLED=%s: пустой адрес допустим', (flag) => {
		expect(() =>
			validate({ ...production, ...YANDEX, SUPPORT_ENABLED: flag, SUPPORT_EMAIL: '' }),
		).not.toThrow();
	});

	it('валидный адрес сохраняется, невалидный отклоняется', () => {
		const config = validate({
			...production,
			...YANDEX,
			SUPPORT_EMAIL: 'support@example.com',
		});
		expect(config.SUPPORT_EMAIL).toBe('support@example.com');
		expect(() => validate({ ...production, ...YANDEX, SUPPORT_EMAIL: 'invalid' })).toThrow(
			/SUPPORT_EMAIL/,
		);
	});
});
