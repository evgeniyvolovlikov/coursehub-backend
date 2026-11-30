import type { ReviewActor, ReviewCourseTarget, ReviewRecord } from '../entities/review.entity';
import {
	ReviewCourseNotFoundException,
	ReviewNotFoundException,
} from '../exceptions/review.exceptions';
import type { IReviewRepository } from '../repositories/review.repository.interface';
import { isReviewListed } from '../utils/review-policy';

/** Неопубликованный курс для не-админа — тот же 404, что и несуществующий */
export async function loadVisibleCourse(
	repository: IReviewRepository,
	slug: string,
	actor: ReviewActor | null,
): Promise<ReviewCourseTarget> {
	const course = await repository.findCourseBySlug(slug);
	if (!course || !(course.isPublished || actor?.role === 'ADMIN')) {
		throw new ReviewCourseNotFoundException(slug);
	}
	return course;
}

/** Скрытый отзыв для не-админа — 404: по id не достать то, чего не видно в ленте */
export async function loadVisibleReview(
	repository: IReviewRepository,
	id: string,
	actor: ReviewActor | null,
): Promise<ReviewRecord> {
	const record = await repository.findReview(id);
	if (!record || !isReviewListed(record.review, actor)) throw new ReviewNotFoundException(id);
	return record;
}
