import {
	Body,
	Controller,
	Get,
	HttpCode,
	HttpStatus,
	Param,
	ParseUUIDPipe,
	Put,
} from '@nestjs/common';
import {
	ApiBearerAuth,
	ApiForbiddenResponse,
	ApiNoContentResponse,
	ApiNotFoundResponse,
	ApiOkResponse,
	ApiOperation,
	ApiTags,
	ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { CurrentUser } from '@app/auth/decorators/current-user.decorator';
import type { JwtPayload } from '@app/auth/strategies/jwt.strategy';

import type {
	CourseResumeView,
	LessonPositionView,
	PlaybackActor,
} from '@domain/playback/entities/playback.entity';
import {
	GetCourseResumeUseCase,
	GetLessonPositionUseCase,
	SaveLessonPositionUseCase,
} from '@domain/playback/use-cases/playback.use-cases';

import { SaveLessonPositionDto } from './dto/save-lesson-position.dto';

const toActor = (user: JwtPayload): PlaybackActor => ({ id: user.sub, role: user.role });

/**
 * Плеер сохраняет раз в 15 с, на паузе и при уходе: 4–6 запросов в минуту на вкладку.
 * 60 в минуту — запас на несколько вкладок и быструю перемотку с паузами.
 */
const SAVE_THROTTLE = { default: { limit: 60, ttl: 60_000 } };

/**
 * «Продолжить с места»: позиция видео в уроке и последний открытый урок курса.
 * Только для вошедших — у гостя позиция остаётся в localStorage плеера.
 */
@ApiTags('Playback')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ description: 'Только для вошедших' })
@Controller()
export class PlaybackController {
	public constructor(
		private readonly savePosition: SaveLessonPositionUseCase,
		private readonly getPosition: GetLessonPositionUseCase,
		private readonly getResume: GetCourseResumeUseCase,
	) {}

	@Get('courses/lessons/:lessonId/position')
	@ApiOperation({
		summary: 'Позиция видео в уроке',
		description: 'resumeSeconds: null — сначала',
	})
	@ApiOkResponse({ description: 'Позиция', type: Object })
	@ApiForbiddenResponse({ description: 'Платный урок без доступа к курсу' })
	@ApiNotFoundResponse({ description: 'Урок не найден или курс не опубликован' })
	public async position(
		@Param('lessonId', ParseUUIDPipe) lessonId: string,
		@CurrentUser() user: JwtPayload,
	): Promise<LessonPositionView> {
		return this.getPosition.execute(lessonId, toActor(user));
	}

	@Put('courses/lessons/:lessonId/position')
	@HttpCode(HttpStatus.NO_CONTENT)
	@Throttle(SAVE_THROTTLE)
	@ApiOperation({
		summary: 'Сохранить позицию видео',
		description: 'Последняя запись побеждает: перемотка назад тоже сохраняется',
	})
	@ApiNoContentResponse({ description: 'Сохранено' })
	@ApiForbiddenResponse({ description: 'Платный урок без доступа к курсу' })
	@ApiNotFoundResponse({ description: 'Урок не найден или курс не опубликован' })
	public async save(
		@Param('lessonId', ParseUUIDPipe) lessonId: string,
		@Body() dto: SaveLessonPositionDto,
		@CurrentUser() user: JwtPayload,
	): Promise<void> {
		await this.savePosition.execute(lessonId, toActor(user), {
			positionSeconds: dto.positionSeconds,
			durationSeconds: dto.durationSeconds ?? null,
		});
	}

	@Get('courses/:slug/resume')
	@ApiOperation({
		summary: 'Продолжить курс',
		description:
			'Последний открытый урок (IN_PROGRESS), следующий после досмотренного (NEXT_LESSON), ' +
			'последний урок курса (COMPLETED_LAST) или ничего (NOT_STARTED)',
	})
	@ApiOkResponse({ description: 'Куда продолжить', type: Object })
	@ApiNotFoundResponse({ description: 'Курс не найден или не опубликован' })
	public async resume(
		@Param('slug') slug: string,
		@CurrentUser() user: JwtPayload,
	): Promise<CourseResumeView> {
		return this.getResume.execute(slug, toActor(user));
	}
}
