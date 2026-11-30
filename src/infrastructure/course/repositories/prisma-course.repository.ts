import { Injectable } from '@nestjs/common';

import { Prisma } from '@prisma/client';
import { AsyncLocalStorage } from 'node:async_hooks';

import type {
	CourseEntity,
	CourseListItem,
	CourseModuleRange,
	CourseSectionEntity,
	CourseSkeletonEntity,
	CourseSkeletonLessonEntity,
	LessonDetailEntity,
	LessonEntity,
	LessonModuleAssignment,
	LessonNumberRecord,
	LessonProgressCounts,
	LessonTextBlock,
	ModuleRangeInput,
} from '@domain/course/entities/course.entity';
import { LessonNumberTakenException } from '@domain/course/exceptions/lesson-number-taken.exception';
import type { ICourseRepository } from '@domain/course/repositories/course.repository.interface';
import { isLessonReady } from '@domain/course/utils/lesson-readiness';

import { PrismaService } from '../../database/prisma.service';

type LessonInput = Omit<LessonEntity, 'id' | 'createdAt' | 'updatedAt'>;

// Скелет курса не читает служебные поля; videoUrl читается только ради isReady и наружу не уходит
const SKELETON_LESSON_SELECT = {
	id: true,
	sequenceOrder: true,
	title: true,
	description: true,
	block: true,
	durationSeconds: true,
	isFree: true,
	hasCodeEditor: true,
	sectionId: true,
	videoUrl: true,
} satisfies Prisma.LessonSelect;

const MODULE_RANGE_SELECT = {
	id: true,
	title: true,
	orderIndex: true,
	lessonFrom: true,
	lessonTo: true,
} satisfies Prisma.CourseSectionSelect;

// Единственный уникальный индекс урока помимо PK — (courseId, sequenceOrder)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const isUniqueViolation = (error: any): boolean =>
	error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

@Injectable()
export class PrismaCourseRepository implements ICourseRepository {
	public constructor(private readonly prisma: PrismaService) {}

	private readonly transaction = new AsyncLocalStorage<Prisma.TransactionClient>();

	private get db(): Prisma.TransactionClient {
		return this.transaction.getStore() ?? this.prisma;
	}

	private async inTransaction<T>(
		work: (tx: Prisma.TransactionClient) => Promise<T>,
	): Promise<T> {
		const current = this.transaction.getStore();
		return current ? work(current) : this.prisma.$transaction(work);
	}

	public async withCourseLock<T>(courseId: string, work: () => Promise<T>): Promise<T> {
		return this.inTransaction(async (tx) => {
			await tx.$queryRaw`SELECT "id" FROM "courses" WHERE "id" = ${courseId} FOR UPDATE`;
			return this.transaction.run(tx, work);
		});
	}

	private toJsonInput(value: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull {
		return value === null || value === undefined
			? Prisma.JsonNull
			: (value as Prisma.InputJsonValue);
	}

	private toLessonBlock(value: Prisma.JsonValue): LessonTextBlock | null {
		return (value as unknown as LessonTextBlock | null) ?? null;
	}

	// --- Courses ---
	public async listPublishedCourses(): Promise<CourseListItem[]> {
		return this.db.course.findMany({
			where: { isPublished: true },
			select: {
				id: true,
				slug: true,
				title: true,
				description: true,
				isPublished: true,
				status: true,
				priceMinor: true,
			},
			orderBy: [{ title: 'asc' }, { id: 'asc' }],
		});
	}

	public async listOwnedCourses(ownerId: string): Promise<CourseListItem[]> {
		return this.db.course.findMany({
			where: { ownerId },
			select: {
				id: true,
				slug: true,
				title: true,
				description: true,
				isPublished: true,
				status: true,
				priceMinor: true,
			},
			orderBy: [{ title: 'asc' }, { id: 'asc' }],
		});
	}

	public async listPendingCourses(): Promise<CourseListItem[]> {
		return this.db.course.findMany({
			where: { status: 'PENDING_REVIEW' },
			select: {
				id: true,
				slug: true,
				title: true,
				description: true,
				isPublished: true,
				status: true,
				priceMinor: true,
			},
			orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
		});
	}

	public async findCourseById(id: string): Promise<CourseEntity | null> {
		return this.db.course.findUnique({ where: { id } });
	}

	public async findCourseBySlug(slug: string): Promise<CourseEntity | null> {
		return this.db.course.findUnique({ where: { slug } });
	}

	public async findCourseSkeletonBySlug(
		slug: string,
		userId?: string,
	): Promise<CourseSkeletonEntity | null> {
		// Одна выборка урока для обоих списков; прогресс — тем же запросом и только для залогиненного
		const lessonsQuery = {
			orderBy: { sequenceOrder: 'asc' as const },
			select: {
				...SKELETON_LESSON_SELECT,
				progress: userId ? { where: { userId }, select: { isCompleted: true } } : false,
			},
		};

		const course = await this.db.course.findUnique({
			where: { slug },
			select: {
				id: true,
				slug: true,
				title: true,
				description: true,
				isPublished: true,
				ownerId: true,
				status: true,
				priceMinor: true,
				sections: {
					orderBy: { orderIndex: 'asc' },
					select: {
						id: true,
						title: true,
						slug: true,
						orderIndex: true,
						lessonFrom: true,
						lessonTo: true,
						lessons: lessonsQuery,
					},
				},
				// Уроки без секции — в том же запросе (Prisma батчит вложенные выборки, без N+1)
				lessons: { ...lessonsQuery, where: { sectionId: null } },
			},
		});

		if (!course) return null;

		const toSkeletonLesson = ({
			progress,
			block,
			videoUrl,
			...lesson
		}: NonNullable<typeof course>['lessons'][number]): CourseSkeletonLessonEntity => ({
			...lesson,
			block: this.toLessonBlock(block),
			isReady: isLessonReady(videoUrl, this.toLessonBlock(block)),
			...(userId !== undefined
				? { isCompleted: progress?.[0]?.isCompleted ?? false }
				: {}),
		});

		const { lessons: unsectioned, sections, ...courseFields } = course;
		return {
			...courseFields,
			sections: sections.map((section) => ({
				id: section.id,
				title: section.title,
				slug: section.slug,
				orderIndex: section.orderIndex,
				lessonFrom: section.lessonFrom,
				lessonTo: section.lessonTo,
				lessons: section.lessons.map(toSkeletonLesson),
			})),
			unsectionedLessons: unsectioned.map(toSkeletonLesson),
		};
	}

	public async createCourse(
		data: Omit<CourseEntity, 'id' | 'createdAt' | 'updatedAt'>,
	): Promise<CourseEntity> {
		return this.db.course.create({
			data: {
				...data,
				status: data.status ?? (data.isPublished ? 'PUBLISHED' : 'DRAFT'),
			},
		});
	}

	public async updateCourse(
		id: string,
		data: Partial<Omit<CourseEntity, 'id' | 'createdAt' | 'updatedAt'>>,
	): Promise<CourseEntity> {
		const status =
			data.status ??
			(data.isPublished === undefined
				? undefined
				: data.isPublished
					? 'PUBLISHED'
					: 'DRAFT');
		return this.db.course.update({
			where: { id },
			data: { ...data, ...(status !== undefined && { status }) },
		});
	}

	public async deleteCourse(id: string): Promise<void> {
		await this.db.course.delete({ where: { id } });
	}

	// --- Sections ---

	public async findSectionById(id: string): Promise<CourseSectionEntity | null> {
		return this.db.courseSection.findUnique({ where: { id } });
	}

	public async findSectionByCourseIdAndSlug(
		courseId: string,
		slug: string,
	): Promise<CourseSectionEntity | null> {
		return this.db.courseSection.findUnique({
			where: { courseId_slug: { courseId, slug } },
		});
	}

	public async findSectionsByCourseId(courseId: string): Promise<CourseSectionEntity[]> {
		return this.db.courseSection.findMany({
			where: { courseId },
			orderBy: [{ orderIndex: 'asc' }, { createdAt: 'asc' }],
		});
	}

	public async createSection(
		data: Omit<CourseSectionEntity, 'id' | 'createdAt' | 'updatedAt'>,
	): Promise<CourseSectionEntity> {
		return this.db.courseSection.create({ data });
	}

	public async updateSection(
		id: string,
		data: Partial<Pick<CourseSectionEntity, 'title' | 'slug' | 'orderIndex'>>,
	): Promise<CourseSectionEntity> {
		return this.db.courseSection.update({ where: { id }, data });
	}

	public async deleteSection(id: string): Promise<void> {
		await this.db.courseSection.delete({ where: { id } });
	}

	// --- Modules ---

	public async findModuleRanges(courseId: string): Promise<CourseModuleRange[]> {
		const rows = await this.db.courseSection.findMany({
			where: { courseId, lessonFrom: { not: null }, lessonTo: { not: null } },
			select: MODULE_RANGE_SELECT,
			orderBy: { lessonFrom: 'asc' },
		});

		// CHECK в БД гарантирует, что границы заданы парой; фильтр — только для сужения типа
		return rows.flatMap((row) =>
			row.lessonFrom !== null && row.lessonTo !== null
				? [
						{
							sectionId: row.id,
							title: row.title,
							orderIndex: row.orderIndex,
							lessonFrom: row.lessonFrom,
							lessonTo: row.lessonTo,
						},
					]
				: [],
		);
	}

	public async replaceModuleRanges(
		courseId: string,
		ranges: readonly ModuleRangeInput[],
		assignments: readonly LessonModuleAssignment[],
	): Promise<void> {
		// Уроки группируются по модулю: 16 UPDATE вместо 172
		const lessonIdsBySection = new Map<string, string[]>();
		for (const { lessonId, sectionId } of assignments) {
			const ids = lessonIdsBySection.get(sectionId) ?? [];
			ids.push(lessonId);
			lessonIdsBySection.set(sectionId, ids);
		}

		await this.inTransaction(async (tx) => {
			// Ограничение на пересечение диапазонов DEFERRABLE: проверяется на COMMIT,
			// поэтому порядок «сбросить все → записать новые» безопасен
			await tx.courseSection.updateMany({
				where: { courseId },
				data: { lessonFrom: null, lessonTo: null },
			});

			for (const range of ranges) {
				await tx.courseSection.update({
					where: { id: range.sectionId },
					data: { lessonFrom: range.lessonFrom, lessonTo: range.lessonTo },
				});
			}

			for (const [sectionId, lessonIds] of lessonIdsBySection) {
				await tx.lesson.updateMany({
					where: { courseId, id: { in: lessonIds } },
					data: { sectionId },
				});
			}
		});
	}

	// --- Lessons ---

	public async findLessonById(
		lessonId: string,
		userId?: string,
	): Promise<LessonDetailEntity | null> {
		const lesson = await this.db.lesson.findUnique({
			where: { id: lessonId },
			include: {
				progress: userId ? { where: { userId }, select: { isCompleted: true } } : false,
			},
		});
		if (!lesson) return null;

		const { progress, block, createdAt: _c, updatedAt: _u, ...rest } = lesson;
		return {
			...rest,
			block: this.toLessonBlock(block),
			...(userId !== undefined
				? { isCompleted: progress?.[0]?.isCompleted ?? false }
				: {}),
		};
	}

	public async findLessonIdByNumber(
		courseId: string,
		sequenceOrder: number,
	): Promise<string | null> {
		const lesson = await this.db.lesson.findUnique({
			where: { courseId_sequenceOrder: { courseId, sequenceOrder } },
			select: { id: true },
		});
		return lesson?.id ?? null;
	}

	public async findLessonNumbers(courseId: string): Promise<LessonNumberRecord[]> {
		return this.db.lesson.findMany({
			where: { courseId },
			select: { id: true, sequenceOrder: true, sectionId: true },
			orderBy: { sequenceOrder: 'asc' },
		});
	}

	public async createLesson(data: LessonInput): Promise<LessonEntity> {
		const { block, ...rest } = data;
		try {
			const created = await this.db.lesson.create({
				data: { ...rest, block: this.toJsonInput(block) },
			});
			return { ...created, block: this.toLessonBlock(created.block) };
		} catch (error) {
			// Гонка двух запросов с одинаковым номером: доменная 409 вместо безликой P2002
			if (isUniqueViolation(error))
				throw new LessonNumberTakenException(data.sequenceOrder);
			throw error;
		}
	}

	public async updateLesson(
		id: string,
		data: Partial<Omit<LessonInput, 'courseId'>>,
	): Promise<LessonEntity> {
		const { block, ...rest } = data;
		try {
			const updated = await this.db.lesson.update({
				where: { id },
				data: {
					...rest,
					...(block !== undefined ? { block: this.toJsonInput(block) } : {}),
				},
			});
			return { ...updated, block: this.toLessonBlock(updated.block) };
		} catch (error) {
			if (isUniqueViolation(error) && data.sequenceOrder !== undefined) {
				throw new LessonNumberTakenException(data.sequenceOrder);
			}
			throw error;
		}
	}

	public async deleteLesson(id: string): Promise<void> {
		await this.db.lesson.delete({ where: { id } });
	}

	// --- Access & progress ---

	public async checkUserAccess(courseId: string, userId: string): Promise<boolean> {
		const access = await this.db.courseAccess.findUnique({
			where: { userId_courseId: { userId, courseId } },
			select: { userId: true },
		});
		return access !== null;
	}

	public async grantUserAccess(courseId: string, userId: string): Promise<void> {
		await this.db.courseAccess.createMany({
			data: { courseId, userId },
			skipDuplicates: true,
		});
	}

	public async listAccessibleCourses(userId: string): Promise<CourseListItem[]> {
		return this.db.course.findMany({
			where: { isPublished: true, access: { some: { userId } } },
			select: {
				id: true,
				slug: true,
				title: true,
				description: true,
				isPublished: true,
				status: true,
				priceMinor: true,
			},
			orderBy: [{ title: 'asc' }, { id: 'asc' }],
		});
	}

	public async toggleLessonProgress(userId: string, lessonId: string): Promise<boolean> {
		// Один атомарный UPSERT вместо findUnique + upsert: при двойном клике два запроса
		// раньше читали одно состояние и оба записывали одинаковый результат (lost update).
		// Время в UTC явно: колонка TIMESTAMP(3) без tz, Prisma пишет туда UTC.
		const rows = await this.db.$queryRaw<{ isCompleted: boolean }[]>`
			INSERT INTO "user_lesson_progress" ("userId", "lessonId", "isCompleted", "completedAt")
			VALUES (${userId}, ${lessonId}, true, (NOW() AT TIME ZONE 'UTC'))
			ON CONFLICT ("userId", "lessonId") DO UPDATE SET
				"isCompleted" = NOT "user_lesson_progress"."isCompleted",
				"completedAt" = CASE
					WHEN "user_lesson_progress"."isCompleted" THEN NULL
					ELSE (NOW() AT TIME ZONE 'UTC')
				END
			RETURNING "isCompleted"`;
		return rows[0]?.isCompleted ?? false;
	}

	public async countLessonProgress(
		courseId: string,
		userId: string,
	): Promise<LessonProgressCounts> {
		// COUNT на стороне БД вместо загрузки всех уроков курса с прогрессом в память
		const [total, completed] = await this.inTransaction((tx) =>
			Promise.all([
				tx.lesson.count({ where: { courseId } }),
				tx.userLessonProgress.count({
					where: { userId, isCompleted: true, lesson: { courseId } },
				}),
			]),
		);
		return { total, completed };
	}
}
