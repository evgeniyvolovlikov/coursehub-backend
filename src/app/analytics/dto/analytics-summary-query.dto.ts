import { ApiProperty } from '@nestjs/swagger';

import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

import { ANALYTICS_RULE } from '@domain/analytics/utils/analytics-policy';

export class AnalyticsSummaryQueryDto {
	@ApiProperty({
		required: false,
		description: 'Последние N дней, включая сегодня',
		example: 30,
	})
	@IsOptional()
	@Type(() => Number)
	@IsInt()
	@Min(1)
	@Max(ANALYTICS_RULE.MAX_DAYS)
	public days?: number;
}
