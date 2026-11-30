import { Module } from '@nestjs/common';

import {
	DeleteMyReviewUseCase,
	GetCourseReviewSummaryUseCase,
	ListCourseReviewsUseCase,
	ModerateReviewUseCase,
	SaveMyReviewUseCase,
} from '@domain/review/use-cases/reviews.use-cases';
import { REVIEW_REPOSITORY_TOKEN } from '@domain/shared/repository-tokens';

import { PrismaReviewRepository } from '@infrastructure/review/repositories/prisma-review.repository';

import { provideUseCase } from '../app.providers';
import { ReviewsController } from './reviews.controller';

/** Отзывы о курсе (этап 12) */
@Module({
	controllers: [ReviewsController],
	providers: [
		{ provide: REVIEW_REPOSITORY_TOKEN, useClass: PrismaReviewRepository },
		provideUseCase(GetCourseReviewSummaryUseCase, REVIEW_REPOSITORY_TOKEN),
		provideUseCase(ListCourseReviewsUseCase, REVIEW_REPOSITORY_TOKEN),
		provideUseCase(SaveMyReviewUseCase, REVIEW_REPOSITORY_TOKEN),
		provideUseCase(DeleteMyReviewUseCase, REVIEW_REPOSITORY_TOKEN),
		provideUseCase(ModerateReviewUseCase, REVIEW_REPOSITORY_TOKEN),
	],
})
export class ReviewModule {}
