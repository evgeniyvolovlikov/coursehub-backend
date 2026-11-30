import { Module } from '@nestjs/common';

import { GetEngagementSummaryUseCase } from '@domain/engagement/use-cases/get-engagement-summary.use-case';
import { ListMyLikesUseCase } from '@domain/engagement/use-cases/list-my-likes.use-case';
import { RecordArticleViewUseCase } from '@domain/engagement/use-cases/record-article-view.use-case';
import { RecordLessonViewUseCase } from '@domain/engagement/use-cases/record-lesson-view.use-case';
import { SetLikeUseCase } from '@domain/engagement/use-cases/set-like.use-case';
import { ENGAGEMENT_REPOSITORY_TOKEN } from '@domain/shared/repository-tokens';

import { PrismaEngagementRepository } from '@infrastructure/engagement/repositories/prisma-engagement.repository';

import { provideUseCase } from '../app.providers';
import { EngagementController } from './engagement.controller';

/**
 * Просмотры и лайки уроков и статей (этапы 7–8). Комментарии и уведомления — в
 * CommentsModule: на старте они выключены, а просмотры и лайки работают всегда.
 */
@Module({
	controllers: [EngagementController],
	providers: [
		{ provide: ENGAGEMENT_REPOSITORY_TOKEN, useClass: PrismaEngagementRepository },
		provideUseCase(GetEngagementSummaryUseCase, ENGAGEMENT_REPOSITORY_TOKEN),
		provideUseCase(SetLikeUseCase, ENGAGEMENT_REPOSITORY_TOKEN),
		provideUseCase(RecordLessonViewUseCase, ENGAGEMENT_REPOSITORY_TOKEN),
		provideUseCase(RecordArticleViewUseCase, ENGAGEMENT_REPOSITORY_TOKEN),
		provideUseCase(ListMyLikesUseCase, ENGAGEMENT_REPOSITORY_TOKEN),
	],
})
export class EngagementModule {}
