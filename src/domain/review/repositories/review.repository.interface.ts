import type { FeedCursor } from '@domain/shared/pagination/feed-cursor';

import type {
	NewReview,
	ReviewCourseTarget,
	ReviewRating,
	ReviewRecord,
	ReviewStatus,
} from '../entities/review.entity';

export interface ReviewListQuery {
	courseId: string;
	cursor: FeedCursor | null;
	take: number;
	/** Неопубликованные (на модерации и отклонённые) — только админу */
	includeHidden: boolean;
	/** При includeHidden: только этот статус; null — все */
	status: ReviewStatus | null;
	/** Только отзывы с этой оценкой; null — все */
	rating: ReviewRating | null;
}

// Токен — в @domain/shared/repository-tokens
export interface IReviewRepository {
	findCourseBySlug(slug: string): Promise<ReviewCourseTarget | null>;

	/** Уроки курса, отмеченные пользователем просмотренными */
	countCompletedLessons(courseId: string, userId: string): Promise<number>;

	/** Опубликованные отзывы по оценкам: для средней и распределения */
	countPublishedByRating(courseId: string): Promise<Partial<Record<ReviewRating, number>>>;

	findReview(id: string): Promise<ReviewRecord | null>;

	findReviewByAuthor(courseId: string, authorId: string): Promise<ReviewRecord | null>;

	/** Новые сверху */
	listReviews(query: ReviewListQuery): Promise<ReviewRecord[]>;

	/**
	 * Создать или обновить свой отзыв (один на пользователя и курс). Новый — PENDING.
	 * Если отзыв был и оценка или текст изменились — editedAt и снова PENDING
	 * (премодерация правок). Возвращает id.
	 */
	upsertReview(data: NewReview, now: Date): Promise<string>;

	deleteReview(id: string): Promise<void>;

	setReviewStatus(id: string, status: ReviewStatus): Promise<void>;
}
