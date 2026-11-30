import { ApiProperty } from '@nestjs/swagger';

import { IsNumber, IsOptional, Max, Min } from 'class-validator';

import { PLAYBACK_RULE } from '@domain/playback/utils/playback-policy';

export class SaveLessonPositionDto {
	@ApiProperty({ description: 'Текущая секунда ролика', example: 312.4 })
	@IsNumber({ allowNaN: false, allowInfinity: false })
	@Min(0)
	@Max(PLAYBACK_RULE.MAX_SECONDS)
	public positionSeconds!: number;

	@ApiProperty({
		required: false,
		nullable: true,
		description:
			'Длительность из метаданных видео. Нужна, только если длительность урока в БД ' +
			'не размечена (0): по ней сервер понимает, что урок досмотрен',
		example: 612,
	})
	@IsOptional()
	@IsNumber({ allowNaN: false, allowInfinity: false })
	@Min(0)
	@Max(PLAYBACK_RULE.MAX_SECONDS)
	public durationSeconds?: number | null;
}
