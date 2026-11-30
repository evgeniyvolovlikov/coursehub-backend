import { ApiProperty } from '@nestjs/swagger';

import { Type } from 'class-transformer';
import {
	ArrayMaxSize,
	IsArray,
	IsIn,
	IsOptional,
	IsString,
	MaxLength,
	ValidateNested,
} from 'class-validator';

import {
	ANALYTICS_EVENT_NAMES,
	type AnalyticsEventName,
} from '@domain/analytics/entities/analytics.entity';
import { ANALYTICS_RULE } from '@domain/analytics/utils/analytics-policy';

/** Грубые границы: домен всё равно нормализует путь и реферер */
const RAW_URL_MAX_LENGTH = 2048;

export class AnalyticsEventDto {
	@ApiProperty({ enum: ANALYTICS_EVENT_NAMES, example: 'PAGE_VIEW' })
	@IsIn(ANALYTICS_EVENT_NAMES)
	public name!: AnalyticsEventName;

	@ApiProperty({
		description: 'Путь страницы (query отбрасывается)',
		example: '/courses/modern-angular',
	})
	@IsString()
	@MaxLength(RAW_URL_MAX_LENGTH)
	public path!: string;

	@ApiProperty({ required: false, nullable: true, description: 'Для событий урока' })
	@IsOptional()
	@IsString()
	@MaxLength(64)
	public lessonId?: string | null;

	@ApiProperty({ required: false, nullable: true, description: 'document.referrer' })
	@IsOptional()
	@IsString()
	@MaxLength(RAW_URL_MAX_LENGTH)
	public referrer?: string | null;
}

export class TrackEventsDto {
	@ApiProperty({ type: [AnalyticsEventDto] })
	@IsArray()
	@ArrayMaxSize(ANALYTICS_RULE.MAX_BATCH)
	@ValidateNested({ each: true })
	@Type(() => AnalyticsEventDto)
	public events!: AnalyticsEventDto[];
}
