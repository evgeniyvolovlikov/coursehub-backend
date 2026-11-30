import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { ARTICLE_KIND_PREFIX } from '@domain/shared/curriculum';

/** Наполнение урока из content/course-content.json: всё, чего нет в силлабусе */
export interface LessonContent {
	/** Короткое описание под названием урока */
	description?: string;
	/** Текст под видео (Markdown) */
	markdown?: string;
	/** Прямая ссылка на MP4 или HLS (.m3u8) */
	videoUrl?: string;
	durationSeconds?: number;
}

/**
 * Стартовые тексты курса. Импортируются seed'ом один раз: урок или статья, которые
 * администратор уже менял в админке, не перезаписываются. Дальше источник — админка.
 */
export interface CourseContent {
	/** Сквозной номер урока → наполнение */
	lessons: ReadonlyMap<number, LessonContent>;
	/** Код статьи («Гл-08») → текст в Markdown, без заголовка первого уровня */
	articles: ReadonlyMap<string, string>;
}

export const COURSE_CONTENT_PATH = 'content/course-content.json';

const WORDS_PER_MINUTE = 180;
const LEAD_MAX_LENGTH = 300;
// Совпадает с лимитами DTO: seed не пишет то, что не пропустила бы админка
const LESSON_DESCRIPTION_MAX_LENGTH = 5000;
const TEXT_MAX_LENGTH = 50000;

export class CourseContentError extends Error {
	public constructor(problems: readonly string[]) {
		super(
			[`Некорректный ${COURSE_CONTENT_PATH}:`, ...problems.map((p) => `  • ${p}`)].join(
				'\n',
			),
		);
		this.name = 'CourseContentError';
	}
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const optionalString = (
	entry: Record<string, unknown>,
	key: string,
	where: string,
	maxLength: number,
	problems: string[],
): string | undefined => {
	const value = entry[key];
	if (value === undefined) return undefined;
	if (typeof value !== 'string' || value.trim() === '') {
		problems.push(`${where}.${key}: непустая строка или поле отсутствует.`);
		return undefined;
	}
	if (value.length > maxLength) {
		problems.push(`${where}.${key}: длиннее ${maxLength} символов.`);
		return undefined;
	}
	return value;
};

function parseLesson(
	number: string,
	raw: unknown,
	problems: string[],
): [number, LessonContent] | null {
	const where = `lessons.${number}`;
	const lessonNumber = Number(number);
	if (!Number.isInteger(lessonNumber) || lessonNumber < 1) {
		problems.push(`${where}: номер урока — целое число от 1.`);
		return null;
	}
	if (!isRecord(raw)) {
		problems.push(`${where}: ожидается объект.`);
		return null;
	}

	const content: LessonContent = {};
	const description = optionalString(
		raw,
		'description',
		where,
		LESSON_DESCRIPTION_MAX_LENGTH,
		problems,
	);
	const markdown = optionalString(raw, 'markdown', where, TEXT_MAX_LENGTH, problems);
	const videoUrl = optionalString(raw, 'videoUrl', where, 2048, problems);
	if (description !== undefined) content.description = description;
	if (markdown !== undefined) content.markdown = markdown;
	if (videoUrl !== undefined) {
		if (/^https:\/\//.test(videoUrl)) content.videoUrl = videoUrl;
		else problems.push(`${where}.videoUrl: только https-ссылка.`);
	}

	const duration = raw['durationSeconds'];
	if (duration !== undefined) {
		if (typeof duration === 'number' && Number.isInteger(duration) && duration >= 0) {
			content.durationSeconds = duration;
		} else {
			problems.push(`${where}.durationSeconds: целое число секунд от 0.`);
		}
	}
	return [lessonNumber, content];
}

/** Разбор и проверка JSON: ошибки собираются все сразу, как в parseSeedOptions */
export function parseCourseContent(raw: unknown): CourseContent {
	const problems: string[] = [];
	if (!isRecord(raw) || !isRecord(raw['lessons']) || !isRecord(raw['articles'])) {
		throw new CourseContentError(['ожидается объект с полями lessons и articles.']);
	}

	const lessons = new Map<number, LessonContent>();
	for (const [number, entry] of Object.entries(raw['lessons'])) {
		const parsed = parseLesson(number, entry, problems);
		if (parsed) lessons.set(parsed[0], parsed[1]);
	}

	const codePattern = new RegExp(
		`^(${Object.values(ARTICLE_KIND_PREFIX).join('|')})-\\d{2}$`,
	);
	const articles = new Map<string, string>();
	for (const [code, text] of Object.entries(raw['articles'])) {
		if (!codePattern.test(code)) {
			problems.push(`articles.${code}: код статьи в формате «Гл-08».`);
		} else if (typeof text !== 'string' || text.trim() === '') {
			problems.push(`articles.${code}: текст статьи — непустая строка.`);
		} else if (text.length > TEXT_MAX_LENGTH) {
			problems.push(`articles.${code}: длиннее ${TEXT_MAX_LENGTH} символов.`);
		} else {
			articles.set(code, text);
		}
	}

	if (problems.length > 0) throw new CourseContentError(problems);
	return { lessons, articles };
}

/** Читает файл относительно рабочей папки процесса (корень репозитория или /app в образе) */
export function loadCourseContent(path: string = COURSE_CONTENT_PATH): CourseContent {
	const raw: unknown = JSON.parse(readFileSync(resolve(process.cwd(), path), 'utf8'));
	return parseCourseContent(raw);
}

/** Первый абзац Markdown без разметки — подводка статьи и описание для поисковиков */
export function leadOf(markdown: string): string {
	const paragraph =
		markdown
			.split(/\n\s*\n/)
			.map((block) => block.trim())
			.find((block) => block !== '' && !/^(#|```|>|[-*] |\d+\. |!\[)/.test(block)) ?? '';
	const plain = paragraph
		.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/[*_`]/g, '')
		.replace(/\s+/g, ' ')
		.trim();
	return plain.length > LEAD_MAX_LENGTH ? `${plain.slice(0, LEAD_MAX_LENGTH - 1)}…` : plain;
}

export function readingMinutes(markdown: string): number {
	const words = markdown.split(/\s+/).filter(Boolean).length;
	return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
}
