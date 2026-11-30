import { formatArticleCode, isValidArticleKindNumber, parseArticleCode } from './article-code';

describe('коды статей', () => {
	it.each([
		[{ kind: 'GLOSSARY', kindNumber: 8 }, 'Гл-08'],
		[{ kind: 'CHEATSHEET', kindNumber: 1 }, 'Шп-01'],
		[{ kind: 'ALGORITHM', kindNumber: 17 }, 'Ал-17'],
		[{ kind: 'INTERVIEW_TASK', kindNumber: 25 }, 'Зд-25'],
	] as const)('%o → %s', (code, expected) => {
		expect(formatArticleCode(code)).toBe(expected);
	});

	it.each(['Гл-08', 'гл08', 'ГЛ 8', 'Гл–8', ' Гл - 08 '])(
		'разбирает пользовательский ввод «%s»',
		(raw) => {
			expect(parseArticleCode(raw)).toEqual({ kind: 'GLOSSARY', kindNumber: 8 });
		},
	);

	it.each(['Гл-00', 'Гл-100', 'Xx-08', 'linkedSignal', '', 'Гл-'])('«%s» — не код', (raw) => {
		expect(parseArticleCode(raw)).toBeNull();
	});

	it('формат и разбор взаимно обратны для всех допустимых номеров', () => {
		for (let kindNumber = 1; kindNumber <= 99; kindNumber++) {
			const code = { kind: 'ALGORITHM', kindNumber } as const;
			expect(parseArticleCode(formatArticleCode(code))).toEqual(code);
		}
	});

	it.each([
		[1, true],
		[99, true],
		[0, false],
		[100, false],
		[1.5, false],
	])('номер %p допустим: %p', (value, expected) => {
		expect(isValidArticleKindNumber(value)).toBe(expected);
	});
});
