import { SYLLABUS_COURSE } from '@domain/shared/curriculum/syllabus';

/** seed — создать недостающее и сверить; check — только сверка, без записи в БД */
export type SeedMode = 'seed' | 'check';

/**
 * Какие уроки seed перезаписывает текстом из content/course-content.json, даже если
 * текст уже есть: 'all' — все, набор — по номерам, null — никакие (по умолчанию)
 */
export type LessonOverwrite = 'all' | ReadonlySet<number> | null;

export type SeedOptions =
	| { mode: 'seed'; courseSlug: string; overwriteLessons: LessonOverwrite }
	| { mode: 'check'; courseSlug: string };

export class SeedOptionsError extends Error {
	public constructor(problems: readonly string[]) {
		super(['Некорректные параметры seed:', ...problems.map((p) => `  • ${p}`)].join('\n'));
		this.name = 'SeedOptionsError';
	}
}

// Совпадает с правилом слагов курса и секций в DTO
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MODE_FLAGS: Readonly<Record<string, SeedMode>> = { '--check': 'check' };
const OVERWRITE_FLAG = '--overwrite-lessons';

/** «--overwrite-lessons» — все уроки, «--overwrite-lessons=1,5,12» — перечисленные */
function parseOverwrite(argv: readonly string[], problems: string[]): LessonOverwrite {
	const flag = argv.find(
		(arg) => arg === OVERWRITE_FLAG || arg.startsWith(`${OVERWRITE_FLAG}=`),
	);
	if (flag === undefined) return null;
	if (flag === OVERWRITE_FLAG) return 'all';

	const list = flag.slice(OVERWRITE_FLAG.length + 1).split(',');
	const numbers = list.map((part) => Number(part.trim()));
	if (numbers.some((n) => !Number.isInteger(n) || n < 1)) {
		problems.push(
			`${OVERWRITE_FLAG}: номера уроков через запятую, например ${OVERWRITE_FLAG}=1,5,12.`,
		);
		return null;
	}
	return new Set(numbers);
}

/**
 * Параметры из окружения и аргументов командной строки:
 *   SEED_COURSE_SLUG — слаг курса, по умолчанию «regression-course»;
 *   --check          — только сверка с силлабусом;
 *   --overwrite-lessons[=1,5] — перезаписать описание и текст уроков (все или перечисленные)
 *                      из content/course-content.json, даже если они уже заполнены.
 */
export function parseSeedOptions(
	env: Readonly<Record<string, string | undefined>>,
	argv: readonly string[],
): SeedOptions {
	const problems: string[] = [];
	// Пустая строка в .env — то же, что отсутствие переменной
	const read = (key: string): string | null => {
		const value = env[key]?.trim();
		return value ? value : null;
	};

	const unknown = argv.filter(
		(arg) =>
			arg.startsWith('--') &&
			!(arg in MODE_FLAGS) &&
			arg !== OVERWRITE_FLAG &&
			!arg.startsWith(`${OVERWRITE_FLAG}=`),
	);
	if (unknown.length > 0) {
		problems.push(
			`Неизвестные аргументы: ${unknown.join(', ')}. Допустимы --check и ${OVERWRITE_FLAG}.`,
		);
	}
	const mode: SeedMode = argv.some((arg) => MODE_FLAGS[arg] === 'check') ? 'check' : 'seed';
	const overwriteLessons = parseOverwrite(argv, problems);
	if (mode === 'check' && overwriteLessons !== null) {
		problems.push(`${OVERWRITE_FLAG} не сочетается с --check: сверка ничего не пишет.`);
	}

	const courseSlug = read('SEED_COURSE_SLUG') ?? SYLLABUS_COURSE.slug;
	if (!SLUG_PATTERN.test(courseSlug)) {
		problems.push(
			`SEED_COURSE_SLUG «${courseSlug}»: только строчная латиница, цифры и дефисы.`,
		);
	}

	if (problems.length > 0) {
		throw new SeedOptionsError(problems);
	}
	if (mode === 'check') return { mode, courseSlug };
	return { mode, courseSlug, overwriteLessons };
}
