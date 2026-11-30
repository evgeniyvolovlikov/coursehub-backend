import { Injectable } from '@nestjs/common';

import type { Prisma } from '@prisma/client';

import type {
	CourseReviewEntity,
	NewReview,
	ReviewAuthor,
	ReviewCourseTarget,
	ReviewRating,
	ReviewRecord,
	ReviewStatus,
} from '@domain/review/entities/review.entity';
import type {
	IReviewRepository,
	ReviewListQuery,
} from '@domain/review/repositories/review.repository.interface';

import { PrismaService } from '../../database/prisma.service';

/** Профиль создаётся при регистрации; если его нет — нейтральное имя вместо падения */
const FALLBACK_USERNAME = 'Пользователь';

const REVIEW_SELECT = {
	id: true,
	courseId: true,
	authorId: true,
	rating: true,
	body: true,
	status: true,
	editedAt: true,
	createdAt: true,
	updatedAt: true,
	author: { select: { id: true, profile: { select: { username: true, avatarUrl: true } } } },
} as const satisfies Prisma.CourseReviewSelect;

interface ReviewRow extends Omit<CourseReviewEntity, 'rating'> {
	rating: number;
	author: { id: string; profile: { username: string; avatarUrl: string | null } | null };
}

const toAuthor = (row: ReviewRow['author']): ReviewAuthor => ({
	id: row.id,
	username: row.profile?.username ?? FALLBACK_USERNAME,
	avatarUrl: row.profile?.avatarUrl ?? null,
});

// CHECK в БД гарантирует 1..5 — приведение к литеральному типу безопасно
const toRecord = ({ author, rating, ...review }: ReviewRow): ReviewRecord => ({
	review: { ...review, rating: rating as ReviewRating },
	author: toAuthor(author),
});

/** Строго раньше курсора в порядке (createdAt, id) — лента «новые сверху» */
const beforeCursor = (query: ReviewListQuery): Prisma.CourseReviewWhereInput => {
	if (query.cursor === null) return {};
	const { createdAt, id } = query.cursor;
	return { OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: id } }] };
};

@Injectable()
export class PrismaReviewRepository implements IReviewRepository {
	public constructor(private readonly prisma: PrismaService) {}

	public async findCourseBySlug(slug: string): Promise<ReviewCourseTarget | null> {
		const course = await this.prisma.course.findUnique({
			where: { slug },
			select: { id: true, isPublished: true, _count: { select: { lessons: true } } },
		});
		return course
			? {
					id: course.id,
					isPublished: course.isPublished,
					lessonsCount: course._count.lessons,
				}
			: null;
	}

	public async countCompletedLessons(courseId: string, userId: string): Promise<number> {
		return this.prisma.userLessonProgress.count({
			where: { userId, isCompleted: true, lesson: { courseId } },
		});
	}

	public async countPublishedByRating(
		courseId: string,
	): Promise<Partial<Record<ReviewRating, number>>> {
		const groups = await this.prisma.courseReview.groupBy({
			by: ['rating'],
			where: { courseId, status: 'PUBLISHED' },
			_count: { _all: true },
		});
		const counts: Partial<Record<ReviewRating, number>> = {};
		for (const group of groups) counts[group.rating as ReviewRating] = group._count._all;
		return counts;
	}

	public async findReview(id: string): Promise<ReviewRecord | null> {
		const row = await this.prisma.courseReview.findUnique({
			where: { id },
			select: REVIEW_SELECT,
		});
		return row ? toRecord(row) : null;
	}

	public async findReviewByAuthor(
		courseId: string,
		authorId: string,
	): Promise<ReviewRecord | null> {
		const row = await this.prisma.courseReview.findUnique({
			where: { courseId_authorId: { courseId, authorId } },
			select: REVIEW_SELECT,
		});
		return row ? toRecord(row) : null;
	}

	public async listReviews(query: ReviewListQuery): Promise<ReviewRecord[]> {
		const rows = await this.prisma.courseReview.findMany({
			where: {
				courseId: query.courseId,
				...(query.includeHidden
					? query.status
						? { status: query.status }
						: {}
					: { status: 'PUBLISHED' }),
				...(query.rating === null ? {} : { rating: query.rating }),
				...beforeCursor(query),
			},
			orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
			take: query.take,
			select: REVIEW_SELECT,
		});
		return rows.map(toRecord);
	}

	public async upsertReview(data: NewReview, now: Date): Promise<string> {
		const key = { courseId_authorId: { courseId: data.courseId, authorId: data.authorId } };
		// Транзакция: «был ли отзыв и изменился ли он» и запись — одним снимком
		return this.prisma.$transaction(async (tx) => {
			const existing = await tx.courseReview.findUnique({
				where: key,
				select: { id: true, rating: true, body: true },
			});
			if (!existing) {
				const { id } = await tx.courseReview.create({
					data: { ...data, status: 'PENDING' },
					select: { id: true },
				});
				return id;
			}
			const changed = existing.rating !== data.rating || existing.body !== data.body;
			if (changed) {
				await tx.courseReview.update({
					where: key,
					data: {
						rating: data.rating,
						body: data.body,
						editedAt: now,
						status: 'PENDING',
					},
				});
			}
			return existing.id;
		});
	}

	public async deleteReview(id: string): Promise<void> {
		await this.prisma.courseReview.deleteMany({ where: { id } });
	}

	public async setReviewStatus(id: string, status: ReviewStatus): Promise<void> {
		await this.prisma.courseReview.update({ where: { id }, data: { status } });
	}
}
