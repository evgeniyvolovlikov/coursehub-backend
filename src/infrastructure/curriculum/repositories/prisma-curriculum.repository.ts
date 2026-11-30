import { Injectable } from '@nestjs/common';

import type { Prisma } from '@prisma/client';

import type {
	CurriculumArticle,
	CurriculumArticlePriority,
	CurriculumArticleStatus,
	CurriculumCourse,
	CurriculumLesson,
	CurriculumLessonWithCourse,
	CurriculumLink,
	CurriculumModule,
} from '@domain/curriculum/entities/curriculum.entity';
import type { ICurriculumRepository } from '@domain/curriculum/repositories/curriculum.repository.interface';
import type { ArticleKind } from '@domain/shared/curriculum';

import { PrismaService } from '../../database/prisma.service';

// Только поля, нужные для панели и силлабуса: без blocks/description
const ARTICLE_SELECT = {
	id: true,
	slug: true,
	title: true,
	status: true,
	kind: true,
	kindNumber: true,
	priority: true,
} satisfies Prisma.ArticleSelect;

const LESSON_SELECT = {
	id: true,
	courseId: true,
	sequenceOrder: true,
	title: true,
} satisfies Prisma.LessonSelect;

type ArticleRecord = Prisma.ArticleGetPayload<{ select: typeof ARTICLE_SELECT }>;
type LessonRecord = Prisma.LessonGetPayload<{ select: typeof LESSON_SELECT }>;

@Injectable()
export class PrismaCurriculumRepository implements ICurriculumRepository {
	public constructor(private readonly prisma: PrismaService) {}

	private mapArticle(record: ArticleRecord): CurriculumArticle {
		return {
			id: record.id,
			slug: record.slug,
			title: record.title,
			status: record.status as CurriculumArticleStatus,
			kind: (record.kind as ArticleKind | null) ?? null,
			kindNumber: record.kindNumber ?? null,
			priority: (record.priority as CurriculumArticlePriority | null) ?? null,
		};
	}

	private mapLesson(record: LessonRecord): CurriculumLesson {
		return {
			id: record.id,
			courseId: record.courseId,
			number: record.sequenceOrder,
			title: record.title,
		};
	}

	public async findCourseBySlug(slug: string): Promise<CurriculumCourse | null> {
		return this.prisma.course.findUnique({
			where: { slug },
			select: { id: true, slug: true, title: true, isPublished: true },
		});
	}

	public async findModules(courseId: string): Promise<CurriculumModule[]> {
		const rows = await this.prisma.courseSection.findMany({
			where: { courseId, lessonFrom: { not: null }, lessonTo: { not: null } },
			select: {
				id: true,
				title: true,
				orderIndex: true,
				lessonFrom: true,
				lessonTo: true,
			},
			orderBy: { lessonFrom: 'asc' },
		});
		// CHECK в БД гарантирует, что границы заданы парой; фильтр — для сужения типа
		return rows.flatMap((row) =>
			row.lessonFrom !== null && row.lessonTo !== null
				? [{ ...row, lessonFrom: row.lessonFrom, lessonTo: row.lessonTo }]
				: [],
		);
	}

	public async findLessonsByCourse(courseId: string): Promise<CurriculumLesson[]> {
		const rows = await this.prisma.lesson.findMany({
			where: { courseId },
			select: LESSON_SELECT,
			orderBy: { sequenceOrder: 'asc' },
		});
		return rows.map((row) => this.mapLesson(row));
	}

	public async findLessonsByIds(ids: readonly string[]): Promise<CurriculumLesson[]> {
		if (ids.length === 0) return [];
		const rows = await this.prisma.lesson.findMany({
			where: { id: { in: [...ids] } },
			select: LESSON_SELECT,
		});
		return rows.map((row) => this.mapLesson(row));
	}

	public async findLinksByCourse(courseId: string): Promise<CurriculumLink[]> {
		// Один JOIN по индексу article_lessons_lessonId_idx: ~100 строк на курс
		const rows = await this.prisma.articleLesson.findMany({
			where: { lesson: { courseId } },
			select: { lessonId: true, article: { select: ARTICLE_SELECT } },
		});
		return rows.map((row) => ({
			lessonId: row.lessonId,
			article: this.mapArticle(row.article),
		}));
	}

	public async findArticleById(id: string): Promise<CurriculumArticle | null> {
		const record = await this.prisma.article.findUnique({
			where: { id },
			select: ARTICLE_SELECT,
		});
		return record ? this.mapArticle(record) : null;
	}

	public async findLessonsOfArticle(
		articleId: string,
	): Promise<CurriculumLessonWithCourse[]> {
		const rows = await this.prisma.articleLesson.findMany({
			where: { articleId },
			select: {
				lesson: {
					select: {
						...LESSON_SELECT,
						course: { select: { slug: true, isPublished: true } },
					},
				},
			},
		});
		return rows.map(({ lesson }) => ({
			...this.mapLesson(lesson),
			courseSlug: lesson.course.slug,
			isCoursePublished: lesson.course.isPublished,
		}));
	}

	public async findCodedArticles(): Promise<CurriculumArticle[]> {
		const rows = await this.prisma.article.findMany({
			where: { kind: { not: null } },
			select: ARTICLE_SELECT,
		});
		return rows.map((row) => this.mapArticle(row));
	}

	public async replaceArticleLessons(
		articleId: string,
		lessonIds: readonly string[],
	): Promise<void> {
		// Существующие связи не пересоздаются (сохраняется createdAt), лишние удаляются
		await this.prisma.$transaction([
			this.prisma.articleLesson.deleteMany({
				where: { articleId, lessonId: { notIn: [...lessonIds] } },
			}),
			this.prisma.articleLesson.createMany({
				data: lessonIds.map((lessonId) => ({ articleId, lessonId })),
				skipDuplicates: true,
			}),
		]);
	}
}
