import type {
	CourseReviewEntity,
	NewReview,
	ReviewAuthor,
	ReviewCourseTarget,
	ReviewRating,
	ReviewRecord,
	ReviewStatus,
} from '../entities/review.entity';
import type {
	IReviewRepository,
	ReviewListQuery,
} from '../repositories/review.repository.interface';

/** Отзывы в памяти — с той же уникальностью (курс, автор), что и в БД */
export class InMemoryReviewRepository implements IReviewRepository {
	public readonly courses = new Map<string, ReviewCourseTarget & { slug: string }>();
	public readonly reviews = new Map<string, CourseReviewEntity>();
	public readonly authors = new Map<string, ReviewAuthor>();
	/** «courseId:userId» → пройдено уроков */
	public readonly progress = new Map<string, number>();
	private clock = new Date('2026-10-21T00:00:00.000Z').getTime();
	private sequence = 0;

	public addCourse(slug: string, lessonsCount = 172, isPublished = true): this {
		this.courses.set(slug, { id: `course-${slug}`, slug, isPublished, lessonsCount });
		return this;
	}

	public addAuthor(id: string, username = id): this {
		this.authors.set(id, { id, username, avatarUrl: null });
		return this;
	}

	public setProgress(slug: string, userId: string, completed: number): this {
		this.progress.set(`course-${slug}:${userId}`, completed);
		return this;
	}

	public async findCourseBySlug(slug: string): Promise<ReviewCourseTarget | null> {
		const course = this.courses.get(slug);
		return course
			? {
					id: course.id,
					isPublished: course.isPublished,
					lessonsCount: course.lessonsCount,
				}
			: null;
	}

	public async countCompletedLessons(courseId: string, userId: string): Promise<number> {
		return this.progress.get(`${courseId}:${userId}`) ?? 0;
	}

	public async countPublishedByRating(
		courseId: string,
	): Promise<Partial<Record<ReviewRating, number>>> {
		const counts: Partial<Record<ReviewRating, number>> = {};
		for (const review of this.reviews.values()) {
			if (review.courseId === courseId && review.status === 'PUBLISHED') {
				counts[review.rating] = (counts[review.rating] ?? 0) + 1;
			}
		}
		return counts;
	}

	public async findReview(id: string): Promise<ReviewRecord | null> {
		const review = this.reviews.get(id);
		return review ? this.toRecord(review) : null;
	}

	public async findReviewByAuthor(
		courseId: string,
		authorId: string,
	): Promise<ReviewRecord | null> {
		const review = [...this.reviews.values()].find(
			(r) => r.courseId === courseId && r.authorId === authorId,
		);
		return review ? this.toRecord(review) : null;
	}

	public async listReviews(query: ReviewListQuery): Promise<ReviewRecord[]> {
		const before = (r: CourseReviewEntity): boolean =>
			query.cursor === null ||
			r.createdAt.getTime() < query.cursor.createdAt.getTime() ||
			(r.createdAt.getTime() === query.cursor.createdAt.getTime() &&
				r.id < query.cursor.id);
		return [...this.reviews.values()]
			.filter(
				(r) =>
					r.courseId === query.courseId &&
					(query.includeHidden
						? query.status === null || r.status === query.status
						: r.status === 'PUBLISHED') &&
					(query.rating === null || r.rating === query.rating) &&
					before(r),
			)
			.sort(
				(a, b) =>
					b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id),
			)
			.slice(0, query.take)
			.map((r) => this.toRecord(r));
	}

	public async upsertReview(data: NewReview, now: Date): Promise<string> {
		const existing = await this.findReviewByAuthor(data.courseId, data.authorId);
		if (existing) {
			const { review } = existing;
			const changed = review.rating !== data.rating || review.body !== data.body;
			this.reviews.set(review.id, {
				...review,
				rating: data.rating,
				body: data.body,
				editedAt: changed ? now : review.editedAt,
				status: changed ? 'PENDING' : review.status,
				updatedAt: now,
			});
			return review.id;
		}
		this.sequence += 1;
		this.clock += 1000;
		const id = `00000000-0000-4000-9000-${String(this.sequence).padStart(12, '0')}`;
		const at = new Date(this.clock);
		this.reviews.set(id, {
			id,
			...data,
			status: 'PENDING',
			editedAt: null,
			createdAt: at,
			updatedAt: at,
		});
		return id;
	}

	public async deleteReview(id: string): Promise<void> {
		this.reviews.delete(id);
	}

	public async setReviewStatus(id: string, status: ReviewStatus): Promise<void> {
		const review = this.reviews.get(id);
		if (review) this.reviews.set(id, { ...review, status });
	}

	private toRecord(review: CourseReviewEntity): ReviewRecord {
		return { review, author: this.authors.get(review.authorId) ?? null };
	}
}
