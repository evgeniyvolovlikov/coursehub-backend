import { ApiPropertyOptional } from '@nestjs/swagger';

import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class CommentPageQueryDto {
	@ApiPropertyOptional({ description: 'nextCursor / repliesCursor из прошлого ответа' })
	@IsOptional()
	@IsString()
	@MaxLength(100)
	public cursor?: string;

	@ApiPropertyOptional({ description: 'Размер страницы, 1–50', example: 20 })
	@IsOptional()
	@Type(() => Number)
	@IsInt()
	@Min(1)
	@Max(50)
	public limit?: number;
}
