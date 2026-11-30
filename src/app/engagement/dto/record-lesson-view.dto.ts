import { ApiProperty } from '@nestjs/swagger';

import { IsNumber, IsOptional, Max, Min } from 'class-validator';

// Сутки: дольше видеоурока не бывает, больше — мусор в запросе
const MAX_SECONDS = 24 * 60 * 60;

export class RecordLessonViewDto {
	@ApiProperty({
		description:
			'Сумма реально проигранных отрезков видео, в секундах (без перемотки и пауз). ' +
			'Засчитывается от min(30 с, 25% длительности)',
		example: 31.5,
	})
	@IsNumber({ allowNaN: false, allowInfinity: false })
	@Min(0)
	@Max(MAX_SECONDS)
	public watchedSeconds!: number;

	@ApiProperty({
		required: false,
		nullable: true,
		description:
			'Длительность из метаданных видео. Используется, только если длительность урока ' +
			'в БД не размечена (0)',
		example: 612,
	})
	@IsOptional()
	@IsNumber({ allowNaN: false, allowInfinity: false })
	@Min(0)
	@Max(MAX_SECONDS)
	public durationSeconds?: number | null;
}
