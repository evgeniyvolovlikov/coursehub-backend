/**
 * Отзывы о курсе: оценка 1–5 и необязательный текст. Один отзыв на пользователя и курс
 * (повторная отправка — правка). Собственные минимальные типы: соседние домены
 * (user, course) напрямую не импортируются — так требуют границы архитектуры.
 */

export type ReviewRole = 'USER' | 'ADMIN';

export interface ReviewActor {
	id: string;
	role: ReviewRole;
}

/**
 * Премодерация: новый или изменённый отзыв — PENDING, публично виден только PUBLISHED.
 * HIDDEN — отклонён модератором (или снят с публикации).
 */
export type ReviewStatus = 'PENDING' | 'PUBLISHED' | 'HIDDEN';

export type ReviewRating = 1 | 2 | 3 | 4 | 5;

export const REVIEW_RATINGS: readonly ReviewRating[] = [1, 2, 3, 4, 5];

/** Строка course_reviews */
export interface CourseReviewEntity {
	id: string;
	courseId: string;
	authorId: string;
	rating: ReviewRating;
	/** '' — отзыв только оценкой */
	body: string;
	status: ReviewStatus;
	editedAt: Date | null;
	createdAt: Date;
	updatedAt: Date;
}

export interface ReviewAuthor {
	id: string;
	username: string;
	avatarUrl: string | null;
}

/** Курс как объект отзывов: виден, если опубликован (или смотрит админ) */
export interface ReviewCourseTarget {
	id: string;
	isPublished: boolean;
	/** Сколько уроков в курсе — для порога «прошёл часть курса» */
	lessonsCount: number;
}

export interface ReviewRecord {
	review: CourseReviewEntity;
	author: ReviewAuthor | null;
}

export interface NewReview {
	courseId: string;
	authorId: string;
	rating: ReviewRating;
	body: string;
}

export interface ReviewPermissions {
	canEdit: boolean;
	canHide: boolean;
	canRestore: boolean;
}

export interface ReviewView {
	id: string;
	rating: ReviewRating;
	/** null — пустой текст: отзыв только оценкой */
	body: string | null;
	status: ReviewStatus;
	author: ReviewAuthor | null;
	editedAt: Date | null;
	createdAt: Date;
	permissions: ReviewPermissions;
}

/** Сводка для лендинга: только опубликованные отзывы */
export interface ReviewSummary {
	count: number;
	/** Средняя с одним знаком после запятой; null — отзывов нет */
	average: number | null;
	/** Сколько отзывов на каждую оценку: ключи «1»…«5» */
	distribution: Record<`${ReviewRating}`, number>;
}

/** Может ли текущий пользователь оставить отзыв, и его отзыв, если есть */
export interface MyReviewState {
	canReview: boolean;
	/** Почему нельзя: null — можно */
	reason: 'ADMIN' | 'NOT_ENOUGH_PROGRESS' | null;
	completedLessons: number;
	requiredLessons: number;
	review: ReviewView | null;
}

export interface CourseReviewSummary extends ReviewSummary {
	courseId: string;
	/** null — гость */
	me: MyReviewState | null;
}
