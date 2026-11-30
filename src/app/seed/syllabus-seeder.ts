import { randomBytes } from 'node:crypto';

import type { ArticleEntity } from '@domain/article/entities/article.entity';
import { ArticleAlreadyExistsException } from '@domain/article/exceptions/article-already-exists.exception';
import type { IArticleRepository } from '@domain/article/repositories/article.repository.interface';
import { CreateArticleUseCase } from '@domain/article/use-cases/create-article.use-case';
import { UpdateArticleUseCase } from '@domain/article/use-cases/update-article.use-case';
import type { CourseEntity, ModuleRangeInput } from '@domain/course/entities/course.entity';
import type { ICourseRepository } from '@domain/course/repositories/course.repository.interface';
import { CreateCourseSectionUseCase } from '@domain/course/use-cases/create-course-section.use-case';
import { CreateCourseUseCase } from '@domain/course/use-cases/create-course.use-case';
import { CreateLessonUseCase } from '@domain/course/use-cases/create-lesson.use-case';
import { ReplaceModuleRangesUseCase } from '@domain/course/use-cases/replace-module-ranges.use-case';
import { UpdateLessonUseCase } from '@domain/course/use-cases/update-lesson.use-case';
import { CurriculumCourseNotFoundException } from '@domain/curriculum/exceptions/curriculum.exceptions';
import type { ICurriculumRepository } from '@domain/curriculum/repositories/curriculum.repository.interface';
import { loadCourseSnapshot } from '@domain/curriculum/use-cases/load-course-snapshot';
import { SetArticleLessonsUseCase } from '@domain/curriculum/use-cases/set-article-lessons.use-case';
import {
	type SyllabusReconciliation,
	reconcileWithSyllabus,
} from '@domain/curriculum/utils/syllabus-reconciliation';
import { ARTICLE_KINDS, type ArticleKind, formatArticleCode } from '@domain/shared/curriculum';
import {
	SYLLABUS_ARTICLES,
	SYLLABUS_COURSE,
	SYLLABUS_LESSONS,
	SYLLABUS_MODULES,
} from '@domain/shared/curriculum/syllabus';
import type { UserEntity } from '@domain/user/entities/user.entity';
import type { IUserRepository } from '@domain/user/repositories/user.repository.interface';

import {
	ARTICLE_KIND_DRAFT,
	NAVIGATION_SECTION_TITLE,
	buildArticleDraft,
} from './article-draft';
import { type CourseContent, leadOf, readingMinutes } from './course-content';
import type { LessonOverwrite } from './seed-options';

/** Seed трогает только эти операции пользователей */
export type SeedUserRepository = Pick<IUserRepository, 'findFirstAdmin' | 'create'>;

export interface SeedRepositories {
	courses: ICourseRepository;
	articles: IArticleRepository;
	curriculum: ICurriculumRepository;
	users: SeedUserRepository;
}

export interface SeedReport {
	/** Автор материалов seed'а; created — создан этим запуском и ждёт первого входа */
	admin: { id: string; created: boolean };
	course: { id: string; slug: string; created: boolean };
	modules: {
		created: number;
		existing: number;
		rangesChanged: boolean;
		lessonsReassigned: number;
	};
	lessons: { created: number; existing: number };
	navigation: { sectionCreated: boolean; categoriesCreated: number };
	articles: {
		/** Коды созданных черновиков */
		created: string[];
		existing: number;
		/** Коды статей, у которых уроки приведены к плану */
		relinked: string[];
	};
	/** Импорт стартовых текстов; null — запуск без content/course-content.json */
	content: {
		/** Уроков, получивших описание, текст или видео */
		lessonsFilled: number;
		/** Коды статей, черновик которых заменён текстом и опубликован */
		articlesPublished: string[];
	} | null;
	/** Ошибки по отдельным статьям, из-за которых они пропущены */
	skipped: string[];
	reconciliation: SyllabusReconciliation;
}

/** Слаг username для созданного seed'ом админа: тот же формат, что у OAuth-регистрации */
const ADMIN_USERNAME_PREFIX = 'admin_';
const USERNAME_SUFFIX_BYTES = 4;

const sameSet = (a: readonly string[], b: readonly string[]): boolean => {
	const left = new Set(a);
	const right = new Set(b);
	return left.size === right.size && [...left].every((id) => right.has(id));
};

/**
 * Наполнение синтетического регрессионного курса и контрольная сверка.
 *
 * Все записи идут через те же use-case'ы, что и API: модуль урока вычисляется
 * CreateLessonUseCase, диапазоны модулей валидирует ReplaceModuleRangesUseCase, коды статей
 * проверяет CreateArticleUseCase, связи пишет SetArticleLessonsUseCase. Поэтому seed не может
 * записать то, что запретил бы админке.
 *
 * Идемпотентность: сущности находятся по естественным ключам (слаг курса, слаг секции
 * в курсе, номер урока, код статьи) и создаются только при отсутствии. Тексты курса, уроков
 * и статей, изменённые после первого запуска, не перезаписываются. Приводятся к плану
 * только данные связи «Статья → Урок → Модуль»: диапазоны модулей и уроки статей.
 * Seed не атомарен целиком: после сбоя повторный запуск дозаполнит недостающее.
 */
export class SyllabusSeeder {
	private readonly createCourse: CreateCourseUseCase;
	private readonly createSection: CreateCourseSectionUseCase;
	private readonly replaceModuleRanges: ReplaceModuleRangesUseCase;
	private readonly createLesson: CreateLessonUseCase;
	private readonly createArticle: CreateArticleUseCase;
	private readonly setArticleLessons: SetArticleLessonsUseCase;
	private readonly updateLesson: UpdateLessonUseCase;
	private readonly updateArticle: UpdateArticleUseCase;

	/**
	 * content — стартовые тексты уроков и статей. Пишутся только в пустые поля: урок без
	 * описания и текста, статья-черновик seed'а без блоков. Правки из админки не трогаются.
	 */
	public constructor(
		private readonly repositories: SeedRepositories,
		private readonly content: CourseContent | null = null,
	) {
		this.createCourse = new CreateCourseUseCase(repositories.courses);
		this.createSection = new CreateCourseSectionUseCase(repositories.courses);
		this.replaceModuleRanges = new ReplaceModuleRangesUseCase(repositories.courses);
		this.createLesson = new CreateLessonUseCase(repositories.courses);
		this.createArticle = new CreateArticleUseCase(repositories.articles);
		this.setArticleLessons = new SetArticleLessonsUseCase(repositories.curriculum);
		this.updateLesson = new UpdateLessonUseCase(repositories.courses);
		this.updateArticle = new UpdateArticleUseCase(repositories.articles);
	}

	public async seed(options: {
		courseSlug: string;
		/** Уроки, текст которых перезаписывается, даже если уже заполнен (--overwrite-lessons) */
		overwriteLessons?: LessonOverwrite;
	}): Promise<SeedReport> {
		const admin = await this.ensureAdmin();
		const course = await this.ensureCourse(options.courseSlug);
		// Диапазоны — до уроков: тогда CreateLessonUseCase сразу вычисляет модуль урока
		const modules = await this.ensureModules(course.entity.id);
		const lessons = await this.ensureLessons(course.entity.id);
		const navigation = await this.ensureNavigation();
		const articles = await this.ensureArticles(
			course.entity.id,
			admin.user.id,
			navigation.categoryIds,
		);
		const content = this.content
			? {
					lessonsFilled: await this.fillLessons(
						course.entity.id,
						this.content,
						options.overwriteLessons ?? null,
					),
					articlesPublished: await this.publishArticles(admin.user.id, this.content),
				}
			: null;

		return {
			admin: { id: admin.user.id, created: admin.created },
			course: {
				id: course.entity.id,
				slug: course.entity.slug,
				created: course.created,
			},
			modules,
			lessons,
			navigation: {
				sectionCreated: navigation.sectionCreated,
				categoriesCreated: navigation.categoriesCreated,
			},
			articles: {
				created: articles.created,
				existing: articles.existing,
				relinked: articles.relinked,
			},
			content,
			skipped: articles.skipped,
			reconciliation: await this.check(course.entity.slug),
		};
	}

	/** Сверка без записи: та же агрегация, что у GET /courses/:slug/article-coverage */
	public async check(courseSlug: string): Promise<SyllabusReconciliation> {
		const { curriculum } = this.repositories;
		const course = await curriculum.findCourseBySlug(courseSlug);
		if (!course) {
			throw new CurriculumCourseNotFoundException(courseSlug);
		}
		const [snapshot, codedArticles] = await Promise.all([
			loadCourseSnapshot(curriculum, course.id),
			curriculum.findCodedArticles(),
		]);
		return reconcileWithSyllabus(course, snapshot, codedArticles);
	}

	// --- Шаги ---

	/**
	 * Автор материалов — самый ранний администратор. Если админов ещё нет, создаётся
	 * администратор без способа входа: первый вход через Яндекс ID под ADMIN_YANDEX_LOGIN
	 * привязывается к нему (почту сайт не хранит, поэтому связь — через логин).
	 */
	private async ensureAdmin(): Promise<{ user: UserEntity; created: boolean }> {
		const { users } = this.repositories;
		const existing = await users.findFirstAdmin();
		if (existing) return { user: existing, created: false };
		const user = await users.create({
			role: 'ADMIN',
			profile: {
				username:
					ADMIN_USERNAME_PREFIX + randomBytes(USERNAME_SUFFIX_BYTES).toString('hex'),
			},
		});
		return { user, created: true };
	}

	private async ensureCourse(
		slug: string,
	): Promise<{ entity: CourseEntity; created: boolean }> {
		const existing = await this.repositories.courses.findCourseBySlug(slug);
		if (existing) return { entity: existing, created: false };

		// Черновик: без видео курс публикует администратор
		const entity = await this.createCourse.execute({
			slug,
			title: SYLLABUS_COURSE.title,
			description: SYLLABUS_COURSE.description,
			isPublished: false,
		});
		return { entity, created: true };
	}

	private async ensureModules(courseId: string): Promise<SeedReport['modules']> {
		const { courses } = this.repositories;
		const sections = new Map(
			(await courses.findSectionsByCourseId(courseId)).map((s) => [s.slug, s]),
		);

		let created = 0;
		const ranges: ModuleRangeInput[] = [];
		for (const module of SYLLABUS_MODULES) {
			let section = sections.get(module.slug);
			if (!section) {
				section = await this.createSection.execute(courseId, {
					title: module.title,
					slug: module.slug,
					orderIndex: module.orderIndex,
				});
				created++;
			}
			ranges.push({
				sectionId: section.id,
				lessonFrom: module.lessonFrom,
				lessonTo: module.lessonTo,
			});
		}

		const before = await courses.findModuleRanges(courseId);
		const rangesChanged =
			before.length !== ranges.length ||
			ranges.some(
				(range) =>
					!before.some(
						(current) =>
							current.sectionId === range.sectionId &&
							current.lessonFrom === range.lessonFrom &&
							current.lessonTo === range.lessonTo,
					),
			);

		// Вызывается и без изменений: use-case заодно чинит модуль у уроков, если он разошёлся
		const { lessonsReassigned } = await this.replaceModuleRanges.execute(courseId, ranges);

		return {
			created,
			existing: SYLLABUS_MODULES.length - created,
			rangesChanged,
			lessonsReassigned,
		};
	}

	private async ensureLessons(courseId: string): Promise<SeedReport['lessons']> {
		const numbers = new Set(
			(await this.repositories.courses.findLessonNumbers(courseId)).map(
				(lesson) => lesson.sequenceOrder,
			),
		);

		let created = 0;
		for (const lesson of SYLLABUS_LESSONS) {
			if (numbers.has(lesson.number)) continue;
			await this.createLesson.execute(courseId, {
				// Модуль не передаётся: use-case вычисляет его по номеру урока
				sectionId: null,
				sequenceOrder: lesson.number,
				title: lesson.title,
				description: null,
				block: null,
				videoUrl: null,
				durationSeconds: 0,
				// Курс бесплатный целиком
				isFree: true,
				hasCodeEditor: false,
			});
			created++;
		}
		return { created, existing: SYLLABUS_LESSONS.length - created };
	}

	private async ensureNavigation(): Promise<{
		categoryIds: Record<ArticleKind, string>;
		sectionCreated: boolean;
		categoriesCreated: number;
	}> {
		const { articles } = this.repositories;
		let section = await articles.findSectionByTitle(NAVIGATION_SECTION_TITLE);
		const sectionCreated = !section;
		section ??= await articles.createSection({
			title: NAVIGATION_SECTION_TITLE,
			orderIndex: 0,
		});

		let categoriesCreated = 0;
		const categoryIds = {} as Record<ArticleKind, string>;
		for (const kind of ARTICLE_KINDS) {
			const { category: title, categoryOrder } = ARTICLE_KIND_DRAFT[kind];
			let category = await articles.findCategoryByTitleAndSection(title, section.id);
			if (!category) {
				category = await articles.createCategory({
					title,
					sectionId: section.id,
					orderIndex: categoryOrder,
				});
				categoriesCreated++;
			}
			categoryIds[kind] = category.id;
		}
		return { categoryIds, sectionCreated, categoriesCreated };
	}

	private async ensureArticles(
		courseId: string,
		authorId: string,
		categoryIds: Readonly<Record<ArticleKind, string>>,
	): Promise<{ created: string[]; existing: number; relinked: string[]; skipped: string[] }> {
		const { articles, courses, curriculum } = this.repositories;
		const lessonIdByNumber = new Map(
			(await courses.findLessonNumbers(courseId)).map((l) => [l.sequenceOrder, l.id]),
		);

		const created: string[] = [];
		const relinked: string[] = [];
		const skipped: string[] = [];
		let existing = 0;

		for (const plan of SYLLABUS_ARTICLES) {
			const code = formatArticleCode(plan);

			let article: ArticleEntity | null = await articles.findByCode(plan);
			if (article) {
				existing++;
			} else {
				try {
					article = await this.createArticle.execute(
						buildArticleDraft(plan, {
							authorId,
							categoryId: categoryIds[plan.kind],
						}),
					);
					created.push(code);
				} catch (error) {
					// Слаг занят статьёй без кода или с другим кодом — решает автор, не seed
					if (!(error instanceof ArticleAlreadyExistsException)) throw error;
					skipped.push(
						`${code}: слаг «${plan.slug}» занят другой статьёй. Присвойте ей код ` +
							`${code} в редакторе или освободите слаг и запустите seed снова.`,
					);
					continue;
				}
			}

			const lessonIds = plan.lessons.flatMap((n) => {
				const id = lessonIdByNumber.get(n);
				return id ? [id] : [];
			});
			if (lessonIds.length !== plan.lessons.length) {
				// Недостижимо после ensureLessons: уроки плана — подмножество силлабуса
				skipped.push(`${code}: не найдены уроки ${plan.lessons.join(', ')}.`);
				continue;
			}

			const current = (await curriculum.findLessonsOfArticle(article.id)).map(
				(l) => l.id,
			);
			if (!sameSet(current, lessonIds)) {
				await this.setArticleLessons.execute(article.id, lessonIds);
				relinked.push(code);
			}
		}

		return { created, existing, relinked, skipped };
	}

	/**
	 * Описание, текст и видео — только урокам, у которых эти поля ещё пусты. Уроки из
	 * overwrite получают описание и текст из файла в любом случае; видео не трогается.
	 */
	private async fillLessons(
		courseId: string,
		content: CourseContent,
		overwrite: LessonOverwrite,
	): Promise<number> {
		const { courses } = this.repositories;
		let filled = 0;
		for (const record of await courses.findLessonNumbers(courseId)) {
			const source = content.lessons.get(record.sequenceOrder);
			if (!source) continue;
			const lesson = await courses.findLessonById(record.id);
			if (!lesson) continue;

			const patch: Parameters<UpdateLessonUseCase['execute']>[1] = {};
			const forced =
				overwrite === 'all' || (overwrite?.has(record.sequenceOrder) ?? false);
			// Описание и текст — парой: урок, который админ уже начал заполнять, не трогаем
			if (forced || (lesson.description === null && lesson.block === null)) {
				if (source.description !== undefined) patch.description = source.description;
				if (source.markdown !== undefined) {
					patch.block = {
						type: 'TEXT',
						data: { format: 'MARKDOWN', content: source.markdown },
					};
				}
			}
			if (lesson.videoUrl === null && source.videoUrl !== undefined) {
				patch.videoUrl = source.videoUrl;
				patch.durationSeconds = source.durationSeconds ?? lesson.durationSeconds;
			}
			if (Object.keys(patch).length === 0) continue;

			await this.updateLesson.execute(record.id, patch);
			filled++;
		}
		return filled;
	}

	/** Черновик seed'а (DRAFT без блоков) получает текст и публикуется; остальные не трогаются */
	private async publishArticles(adminId: string, content: CourseContent): Promise<string[]> {
		const published: string[] = [];
		for (const plan of SYLLABUS_ARTICLES) {
			const code = formatArticleCode(plan);
			const text = content.articles.get(code);
			if (text === undefined) continue;

			const article = await this.repositories.articles.findByCode(plan);
			if (!article || article.status !== 'DRAFT' || article.blocks.length > 0) continue;

			const lead = leadOf(text) || article.leadText;
			await this.updateArticle.execute(
				article.id,
				{
					leadText: lead,
					description: lead,
					status: 'PUBLISHED',
					readingTimeMinutes: readingMinutes(text),
					seo: { ...article.seo, description: lead },
					blocks: [{ type: 'TEXT', data: { format: 'MARKDOWN', content: text } }],
				},
				adminId,
				'ADMIN',
			);
			published.push(code);
		}
		return published;
	}
}
