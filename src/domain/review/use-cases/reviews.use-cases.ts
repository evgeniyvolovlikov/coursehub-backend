import {
	clampPageSize,
	decodeFeedCursor,
	encodeFeedCursor,
	toPage,
} from '@domain/shared/pagination/feed-cursor';

import type {
	CourseReviewSummary,
	MyReviewState,
	ReviewActor,
	ReviewCourseTarget,
	ReviewRating,
	ReviewStatus,
	ReviewView,
} from '../entities/review.entity';
import { InvalidReviewCursorException } from '../exceptions/review.exceptions';
import type { IReviewRepository } from '../repositories/review.repository.interface';
import {
	assertCanModerateReview,
	assertCanReview,
	requiredLessonsForReview,
	reviewBlockReason,
	summarizeRatings,
	toReviewView,
	validateReview,
} from '../utils/review-policy';
import { loadVisibleCourse, loadVisibleReview } from './review-access';

/** Отзывов на страницу ленты */
export const REVIEWS_PER_PAGE = 10;

export interface ReviewPageRequest {
	cursor?: string;
	limit?: number;
	rating?: ReviewRating;
	/** Только для админа: фильтр по статусу */
	status?: ReviewStatus;
}

export interface ReviewPage {
	items: ReviewView[];
	nextCursor: string | null;
}

async function myReviewState(
	repository: IReviewRepository,
	course: ReviewCourseTarget,
	actor: ReviewActor,
): Promise<MyReviewState> {
	const [completedLessons, own] = await Promise.all([
		repository.countCompletedLessons(course.id, actor.id),
		repository.findReviewByAuthor(course.id, actor.id),
	]);
	const requiredLessons = requiredLessonsForReview(course.lessonsCount);
	const reason = reviewBlockReason(actor, completedLessons, requiredLessons);
	return {
		canReview: reason === null,
		reason,
		completedLessons,
		requiredLessons,
		review: own ? toReviewView(own, actor) : null,
	};
}

/**
 * Сводка для лендинга: средняя, число и распределение по оценкам — только опубликованные.
 * Вошедшему — ещё и «могу ли я оставить отзыв» и его собственный отзыв.
 */
export class GetCourseReviewSummaryUseCase {
	public constructor(private readonly repository: IReviewRepository) {}

	public async execute(
		slug: string,
		actor: ReviewActor | null,
	): Promise<CourseReviewSummary> {
		const course = await loadVisibleCourse(this.repository, slug, actor);
		const [counts, me] = await Promise.all([
			this.repository.countPublishedByRating(course.id),
			actor ? myReviewState(this.repository, course, actor) : Promise.resolve(null),
		]);
		return { courseId: course.id, ...summarizeRatings(counts), me };
	}
}

/**
 * Лента отзывов, новые сверху; ?rating=5 — только с этой оценкой. Публично — только
 * опубликованные; админ видит все, ?status=PENDING — очередь модерации.
 */
export class ListCourseReviewsUseCase {
	public constructor(private readonly repository: IReviewRepository) {}

	public async execute(
		slug: string,
		actor: ReviewActor | null,
		request: ReviewPageRequest = {},
	): Promise<ReviewPage> {
		const course = await loadVisibleCourse(this.repository, slug, actor);
		const take = clampPageSize(request.limit, REVIEWS_PER_PAGE);
		const records = await this.repository.listReviews({
			courseId: course.id,
			cursor: decodeFeedCursor(request.cursor, () => new InvalidReviewCursorException()),
			take: take + 1,
			includeHidden: actor?.role === 'ADMIN',
			status: actor?.role === 'ADMIN' ? (request.status ?? null) : null,
			rating: request.rating ?? null,
		});
		const page = toPage(records, take, (record) => encodeFeedCursor(record.review));
		return {
			items: page.items.map((record) => toReviewView(record, actor)),
			nextCursor: page.nextCursor,
		};
	}
}

/**
 * Оставить или изменить свой отзыв (PUT — один отзыв на курс). Порог прогресса
 * проверяется и при правке: правило одно, а прогресс можно сбросить.
 * Новый отзыв и любая правка оценки или текста уходят на модерацию (PENDING): правка
 * опубликованного отзыва снимает его с публикации до повторной проверки.
 */
export class SaveMyReviewUseCase {
	public constructor(
		private readonly repository: IReviewRepository,
		private readonly now: () => Date = () => new Date(),
	) {}

	public async execute(
		slug: string,
		actor: ReviewActor,
		input: { rating: number; body: string },
	): Promise<MyReviewState> {
		const review = validateReview(input);
		const course = await loadVisibleCourse(this.repository, slug, actor);
		const completed = await this.repository.countCompletedLessons(course.id, actor.id);
		assertCanReview(actor, completed, requiredLessonsForReview(course.lessonsCount));

		await this.repository.upsertReview(
			{ courseId: course.id, authorId: actor.id, ...review },
			this.now(),
		);
		return myReviewState(this.repository, course, actor);
	}
}

/**
 * Удалить свой отзыв — без следа и в любом статусе: это решение автора (и его право
 * по 152-ФЗ). Модерацию это не обходит: новый отзыв всё равно уходит на проверку.
 */
export class DeleteMyReviewUseCase {
	public constructor(private readonly repository: IReviewRepository) {}

	public async execute(slug: string, actor: ReviewActor): Promise<MyReviewState> {
		const course = await loadVisibleCourse(this.repository, slug, actor);
		const own = await this.repository.findReviewByAuthor(course.id, actor.id);
		if (own) await this.repository.deleteReview(own.review.id);
		return myReviewState(this.repository, course, actor);
	}
}

/** Админ отклоняет или снимает отзыв (hidden: true) либо одобряет — публикует (false) */
export class ModerateReviewUseCase {
	public constructor(private readonly repository: IReviewRepository) {}

	public async execute(id: string, actor: ReviewActor, hidden: boolean): Promise<ReviewView> {
		const record = await loadVisibleReview(this.repository, id, actor);
		assertCanModerateReview(actor, record.review, hidden);
		await this.repository.setReviewStatus(id, hidden ? 'HIDDEN' : 'PUBLISHED');
		const updated = await loadVisibleReview(this.repository, id, actor);
		return toReviewView(updated, actor);
	}
}
