import {
	type ModuleRange,
	findModuleRangeProblems,
	formatModuleNumber,
	resolveModule,
	validateModuleRanges,
} from './module-ranges';

/** Три модуля встык: 1–8, 9–22, 23–34 — как начало силлабуса */
const RANGES: readonly ModuleRange[] = [
	{ orderIndex: 0, lessonFrom: 1, lessonTo: 8 },
	{ orderIndex: 1, lessonFrom: 9, lessonTo: 22 },
	{ orderIndex: 2, lessonFrom: 23, lessonTo: 34 },
];

describe('resolveModule: модуль вычисляется из номера урока', () => {
	it.each([
		[1, 0],
		[8, 0],
		[9, 1],
		[22, 1],
		[23, 2],
		[34, 2],
	])('урок %i → модуль %i', (lesson, orderIndex) => {
		expect(resolveModule(lesson, RANGES)?.orderIndex).toBe(orderIndex);
	});

	it.each([0, -1, 35, 1.5, Number.NaN])('урок %p вне курса → null', (lesson) => {
		expect(resolveModule(lesson, RANGES)).toBeNull();
	});

	it('возвращает исходный объект модуля, а не копию', () => {
		const modules = [
			{ orderIndex: 0, lessonFrom: 1, lessonTo: 8, id: 'm0', title: 'Старт' },
		];
		expect(resolveModule(3, modules)).toBe(modules[0]);
	});
});

describe('findModuleRangeProblems: диапазоны однозначно задают модуль', () => {
	it('корректные диапазоны — без замечаний', () => {
		expect(findModuleRangeProblems(RANGES, { coverUpTo: 34 })).toEqual([]);
	});

	it('пересечение: урок попал бы в два модуля', () => {
		const ranges = [
			{ orderIndex: 0, lessonFrom: 1, lessonTo: 10 },
			{ orderIndex: 1, lessonFrom: 9, lessonTo: 20 },
		];
		expect(findModuleRangeProblems(ranges)).toEqual([
			'Модуль 01: уроки 9–10 уже входят в другой модуль.',
		]);
	});

	it('дыра: урок без модуля', () => {
		const ranges = [
			{ orderIndex: 0, lessonFrom: 1, lessonTo: 8 },
			{ orderIndex: 1, lessonFrom: 11, lessonTo: 20 },
		];
		expect(findModuleRangeProblems(ranges)).toEqual([
			'Уроки 9–10 не входят ни в один модуль.',
		]);
	});

	it('порядок модулей не совпадает с порядком уроков', () => {
		const ranges = [
			{ orderIndex: 1, lessonFrom: 1, lessonTo: 8 },
			{ orderIndex: 0, lessonFrom: 9, lessonTo: 20 },
		];
		expect(findModuleRangeProblems(ranges)).toHaveLength(1);
	});

	it('уроки курса за пределами последнего модуля', () => {
		expect(findModuleRangeProblems(RANGES, { coverUpTo: 40 })).toEqual([
			'Уроки 35–40 не входят ни в один модуль.',
		]);
	});

	it('собирает все ошибки формы сразу, а не первую', () => {
		const ranges = [
			{ orderIndex: 0, lessonFrom: 0, lessonTo: 8 },
			{ orderIndex: 0, lessonFrom: 12, lessonTo: 9 },
		];
		expect(findModuleRangeProblems(ranges)).toHaveLength(3);
	});

	it('validateModuleRanges бросает исключение со списком нарушений', () => {
		expect(() => validateModuleRanges([], { coverUpTo: 5 })).toThrow();
		expect(() => validateModuleRanges(RANGES)).not.toThrow();
	});
});

describe('formatModuleNumber', () => {
	it.each([
		[0, '00'],
		[2, '02'],
		[15, '15'],
	])('%i → %s', (orderIndex, expected) => {
		expect(formatModuleNumber(orderIndex)).toBe(expected);
	});
});
