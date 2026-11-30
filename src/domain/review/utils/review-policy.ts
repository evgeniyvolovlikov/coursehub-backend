import type {
	CourseReviewEntity,
	MyReviewState,
	ReviewActor,
	ReviewPermissions,
	ReviewRating,
	ReviewRecord,
	ReviewSummary,
	ReviewView,
} from '../entities/review.entity';
import { REVIEW_RATINGS } from '../entities/review.entity';
import {
	InvalidReviewException,
	ReviewActionForbiddenException,
	ReviewNotAllowedException,
} from '../exceptions/review.exceptions';

/**
 * Правила отзывов о курсе.
 *  - Оставить отзыв — после MIN_COMPLETED_LESSONS уроков, отмеченных просмотренными:
 *    отзывы от тех, кто действительно учился. В курсе меньше уроков — нужны все.
 *  - Админ (автор курса) отзывов не пишет: его мнение не равно мнению студента.
 *  - Премодерация: новый или изменённый отзыв ждёт проверки (PENDING) и появляется
 *    в ленте только после одобрения админом. Админ может отклонить (HIDDEN) и вернуть.
 */
export const REVIEW_RULE = {
	MIN_COMPLETED_LESSONS: 10,
	/** Совпадает с CHECK course_reviews_body_check в миграции */
	BODY_MAX_LENGTH: 2000,
} as const;

/** Сколько уроков нужно пройти, чтобы оставить отзыв */
export function requiredLessonsForReview(lessonsCount: number): number {
	return Math.max(1, Math.min(REVIEW_RULE.MIN_COMPLETED_LESSONS, lessonsCount));
}

const isRating = (value: number): value is ReviewRating =>
	(REVIEW_RATINGS as readonly number[]).includes(value);

/**
 * Простой текст, как у комментариев: \r\n → \n, управляющие символы убираются,
 * больше двух пустых строк подряд схлопываются, пробелы по краям обрезаются.
 */
export function normalizeReviewBody(raw: string): string {
	return (
		raw
			.replace(/\r\n?/g, '\n')
			// eslint-disable-next-line no-control-regex -- намеренно вычищаем управляющие символы
			.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
			.replace(/[ \t]+$/gm, '')
			.replace(/\n{4,}/g, '\n\n\n')
			.trim()
	);
}

/** Оценка 1–5 и текст до 2000 символов (пустой — отзыв только оценкой) */
export function validateReview(input: { rating: number; body: string }): {
	rating: ReviewRating;
	body: string;
} {
	const body = normalizeReviewBody(input.body);
	const problems: string[] = [];
	if (!Number.isInteger(input.rating) || !isRating(input.rating)) {
		problems.push('Оценка — целое число от 1 до 5.');
	}
	if (body.length > REVIEW_RULE.BODY_MAX_LENGTH) {
		problems.push(
			`Отзыв длиннее ${REVIEW_RULE.BODY_MAX_LENGTH} символов (сейчас ${body.length}).`,
		);
	}
	if (problems.length > 0 || !isRating(input.rating))
		throw new InvalidReviewException(problems);
	return { rating: input.rating, body };
}

/** Можно ли писать отзыв: причина отказа или null */
export function reviewBlockReason(
	actor: ReviewActor,
	completedLessons: number,
	requiredLessons: number,
): MyReviewState['reason'] {
	if (actor.role === 'ADMIN') return 'ADMIN';
	return completedLessons >= requiredLessons ? null : 'NOT_ENOUGH_PROGRESS';
}

export function assertCanReview(
	actor: ReviewActor,
	completedLessons: number,
	requiredLessons: number,
): void {
	const reason = reviewBlockReason(actor, completedLessons, requiredLessons);
	if (reason) throw new ReviewNotAllowedException(reason, completedLessons, requiredLessons);
}

export function assertCanModerateReview(
	actor: ReviewActor,
	review: Pick<CourseReviewEntity, 'status'>,
	hide: boolean,
): void {
	// hide — отклонить или снять с публикации; иначе — одобрить (опубликовать)
	const target = hide ? 'HIDDEN' : 'PUBLISHED';
	if (actor.role !== 'ADMIN' || review.status === target) {
		throw new ReviewActionForbiddenException(hide ? 'скрыть' : 'вернуть');
	}
}

/** Отзыв на модерации и отклонённый видит только админ (автор — свой, через me) */
export function isReviewListed(
	review: Pick<CourseReviewEntity, 'status'>,
	viewer: ReviewActor | null,
): boolean {
	return review.status === 'PUBLISHED' || viewer?.role === 'ADMIN';
}

export function reviewPermissions(
	review: Pick<CourseReviewEntity, 'authorId' | 'status'>,
	viewer: ReviewActor | null,
): ReviewPermissions {
	const isAdmin = viewer?.role === 'ADMIN';
	return {
		canEdit: viewer !== null && viewer.id === review.authorId,
		// canHide — «Отклонить» / «Снять с публикации», canRestore — «Одобрить»
		canHide: isAdmin && review.status !== 'HIDDEN',
		canRestore: isAdmin && review.status !== 'PUBLISHED',
	};
}

export function toReviewView(record: ReviewRecord, viewer: ReviewActor | null): ReviewView {
	const { review } = record;
	return {
		id: review.id,
		rating: review.rating,
		body: review.body === '' ? null : review.body,
		status: review.status,
		author: record.author,
		editedAt: review.editedAt,
		createdAt: review.createdAt,
		permissions: reviewPermissions(review, viewer),
	};
}

/** Сводка по распределению оценок: среднее — с одним знаком после запятой */
export function summarizeRatings(counts: Partial<Record<ReviewRating, number>>): ReviewSummary {
	const distribution = {} as ReviewSummary['distribution'];
	let count = 0;
	let sum = 0;
	for (const rating of REVIEW_RATINGS) {
		const n = counts[rating] ?? 0;
		distribution[`${rating}`] = n;
		count += n;
		sum += n * rating;
	}
	return {
		count,
		average: count === 0 ? null : Math.round((sum / count) * 10) / 10,
		distribution,
	};
}
