import type {
	ArticleInput,
	ArticleLevel,
	ArticleTag,
} from '@domain/article/entities/article.entity';
import { formatNumberList } from '@domain/curriculum/utils/syllabus-reconciliation';
import { type ArticleKind, resolveModule } from '@domain/shared/curriculum';
import {
	SYLLABUS_COURSE,
	SYLLABUS_MODULES,
	type SyllabusArticle,
} from '@domain/shared/curriculum/syllabus';

/** Раздел навигации для статей боковой панели: по категории на каждый тип кода */
export const NAVIGATION_SECTION_TITLE = 'Справочник курса';

interface KindDraftDefaults {
	/** Категория навигации (Category.title внутри NAVIGATION_SECTION_TITLE) */
	category: string;
	categoryOrder: number;
	/** Как тип называется в тексте: «Глоссарий к уроку 3…» */
	label: string;
	tag: ArticleTag;
	readingTimeMinutes: number;
}

export const ARTICLE_KIND_DRAFT: Readonly<Record<ArticleKind, KindDraftDefaults>> = {
	GLOSSARY: {
		category: 'Глоссарий',
		categoryOrder: 0,
		label: 'Глоссарий',
		tag: 'THEORY',
		readingTimeMinutes: 5,
	},
	CHEATSHEET: {
		category: 'Шпаргалки',
		categoryOrder: 1,
		label: 'Шпаргалка',
		tag: 'THEORY',
		readingTimeMinutes: 3,
	},
	ALGORITHM: {
		category: 'Алгоритмы',
		categoryOrder: 2,
		label: 'Алгоритм',
		tag: 'ALGORITHM',
		readingTimeMinutes: 8,
	},
	INTERVIEW_TASK: {
		category: 'Задачи с собеседований',
		categoryOrder: 3,
		label: 'Задача с собеседования',
		tag: 'EXAMPLE',
		readingTimeMinutes: 10,
	},
};

/** Уровень по фазе модуля первого урока статьи: «Фундамент» — для начинающих */
function draftLevel(plan: SyllabusArticle): ArticleLevel {
	const [firstLesson] = plan.lessons;
	const module =
		firstLesson === undefined ? null : resolveModule(firstLesson, SYLLABUS_MODULES);
	return module?.phase === 'Фундамент' ? 'BEGINNER' : 'INTERMEDIATE';
}

function lessonsPhrase(lessons: readonly number[]): string {
	return lessons.length === 1
		? `к уроку ${formatNumberList(lessons)}`
		: `к урокам ${formatNumberList(lessons)}`;
}

/**
 * Черновик статьи плана. Только служебный текст: статус DRAFT, поэтому студенты видят
 * лишь код статьи в силлабусе, без ссылки. Уровень, теги и время чтения — значения
 * по умолчанию, автор меняет их в редакторе вместе с текстом.
 */
export function buildArticleDraft(
	plan: SyllabusArticle,
	context: { authorId: string; categoryId: string },
): ArticleInput {
	const defaults = ARTICLE_KIND_DRAFT[plan.kind];
	const leadText =
		`${defaults.label} ${plan.code} ${lessonsPhrase(plan.lessons)} ` +
		`курса «${SYLLABUS_COURSE.title}».`;

	return {
		slug: plan.slug,
		title: plan.title,
		leadText,
		description: `Черновик статьи «${plan.title}» из плана статей. Текст ещё не написан.`,
		problemId: null,
		authorId: context.authorId,
		categoryId: context.categoryId,
		tags: [defaults.tag],
		status: 'DRAFT',
		level: draftLevel(plan),
		coverImage: null,
		readingTimeMinutes: defaults.readingTimeMinutes,
		seo: { description: leadText, keywords: ['Обучение', defaults.label.toLowerCase()] },
		blocks: [],
		kind: plan.kind,
		kindNumber: plan.kindNumber,
		priority: plan.priority,
	};
}
