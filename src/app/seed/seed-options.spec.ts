import { SeedOptionsError, parseSeedOptions } from './seed-options';

const ENV = {};

describe('parseSeedOptions: --overwrite-lessons', () => {
	it('по умолчанию ничего не перезаписывает', () => {
		expect(parseSeedOptions(ENV, [])).toMatchObject({
			mode: 'seed',
			overwriteLessons: null,
		});
	});

	it('без номеров — все уроки', () => {
		expect(parseSeedOptions(ENV, ['--overwrite-lessons'])).toMatchObject({
			overwriteLessons: 'all',
		});
	});

	it('с номерами — только перечисленные', () => {
		const options = parseSeedOptions(ENV, ['--overwrite-lessons=1, 5,12']);

		expect(options.mode === 'seed' && options.overwriteLessons).toEqual(
			new Set([1, 5, 12]),
		);
	});

	it('отклоняет кривой список и сочетание с --check', () => {
		expect(() => parseSeedOptions(ENV, ['--overwrite-lessons=1,x'])).toThrow(
			SeedOptionsError,
		);
		expect(() => parseSeedOptions(ENV, ['--overwrite-lessons=0'])).toThrow(
			SeedOptionsError,
		);
		expect(() => parseSeedOptions(ENV, ['--check', '--overwrite-lessons'])).toThrow(
			/не сочетается с --check/,
		);
	});

	it('по-прежнему отклоняет неизвестные флаги', () => {
		expect(() => parseSeedOptions(ENV, ['--force'])).toThrow(
			/Неизвестные аргументы: --force/,
		);
	});
});
