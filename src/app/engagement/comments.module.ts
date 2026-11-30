import { Module } from '@nestjs/common';

import { CreateCommentUseCase } from '@domain/engagement/use-cases/create-comment.use-case';
import { EditCommentUseCase } from '@domain/engagement/use-cases/edit-comment.use-case';
import { GetCommentThreadUseCase } from '@domain/engagement/use-cases/get-comment-thread.use-case';
import { ListCommentRepliesUseCase } from '@domain/engagement/use-cases/list-comment-replies.use-case';
import { ListLessonCommentsUseCase } from '@domain/engagement/use-cases/list-lesson-comments.use-case';
import {
	GetUnreadNotificationsCountUseCase,
	ListNotificationsUseCase,
	MarkNotificationsReadUseCase,
} from '@domain/engagement/use-cases/notifications.use-cases';
import { RemoveCommentUseCase } from '@domain/engagement/use-cases/remove-comment.use-case';
import { ReplyToCommentUseCase } from '@domain/engagement/use-cases/reply-to-comment.use-case';
import { RestoreCommentUseCase } from '@domain/engagement/use-cases/restore-comment.use-case';
import { SetCommentLikeUseCase } from '@domain/engagement/use-cases/set-comment-like.use-case';
import { ENGAGEMENT_REPOSITORY_TOKEN } from '@domain/shared/repository-tokens';

import { PrismaEngagementRepository } from '@infrastructure/engagement/repositories/prisma-engagement.repository';

import { provideUseCase } from '../app.providers';
import { CommentsController } from './comments.controller';
import { NotificationsController } from './notifications.controller';

/**
 * Комментарии под уроками и уведомления об ответах (этапы 9–10). Вынесены из
 * EngagementModule, чтобы выключать их отдельно от просмотров и лайков:
 * подключается только при COMMENTS_ENABLED=true (AppModule). Уведомления — только
 * об ответах на комментарии, поэтому живут здесь же.
 * Репозиторий тот же, что у EngagementModule: состояния у него нет, второй экземпляр
 * безопасен.
 */
@Module({
	controllers: [CommentsController, NotificationsController],
	providers: [
		{ provide: ENGAGEMENT_REPOSITORY_TOKEN, useClass: PrismaEngagementRepository },
		provideUseCase(ListLessonCommentsUseCase, ENGAGEMENT_REPOSITORY_TOKEN),
		provideUseCase(ListCommentRepliesUseCase, ENGAGEMENT_REPOSITORY_TOKEN),
		provideUseCase(CreateCommentUseCase, ENGAGEMENT_REPOSITORY_TOKEN),
		provideUseCase(ReplyToCommentUseCase, ENGAGEMENT_REPOSITORY_TOKEN),
		provideUseCase(EditCommentUseCase, ENGAGEMENT_REPOSITORY_TOKEN),
		provideUseCase(RemoveCommentUseCase, ENGAGEMENT_REPOSITORY_TOKEN),
		provideUseCase(RestoreCommentUseCase, ENGAGEMENT_REPOSITORY_TOKEN),
		provideUseCase(SetCommentLikeUseCase, ENGAGEMENT_REPOSITORY_TOKEN),
		provideUseCase(GetCommentThreadUseCase, ENGAGEMENT_REPOSITORY_TOKEN),
		provideUseCase(ListNotificationsUseCase, ENGAGEMENT_REPOSITORY_TOKEN),
		provideUseCase(GetUnreadNotificationsCountUseCase, ENGAGEMENT_REPOSITORY_TOKEN),
		provideUseCase(MarkNotificationsReadUseCase, ENGAGEMENT_REPOSITORY_TOKEN),
	],
})
export class CommentsModule {}
