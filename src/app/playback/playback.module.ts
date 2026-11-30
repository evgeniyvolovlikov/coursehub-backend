import { Module } from '@nestjs/common';

import {
	GetCourseResumeUseCase,
	GetLessonPositionUseCase,
	SaveLessonPositionUseCase,
} from '@domain/playback/use-cases/playback.use-cases';
import { PLAYBACK_REPOSITORY_TOKEN } from '@domain/shared/repository-tokens';

import { PrismaPlaybackRepository } from '@infrastructure/playback/repositories/prisma-playback.repository';

import { provideUseCase } from '../app.providers';
import { PlaybackController } from './playback.controller';

/** «Продолжить с места» (этап 14) */
@Module({
	controllers: [PlaybackController],
	providers: [
		{ provide: PLAYBACK_REPOSITORY_TOKEN, useClass: PrismaPlaybackRepository },
		// now — значение по умолчанию (системные часы)
		provideUseCase(SaveLessonPositionUseCase, PLAYBACK_REPOSITORY_TOKEN),
		provideUseCase(GetLessonPositionUseCase, PLAYBACK_REPOSITORY_TOKEN),
		provideUseCase(GetCourseResumeUseCase, PLAYBACK_REPOSITORY_TOKEN),
	],
})
export class PlaybackModule {}
