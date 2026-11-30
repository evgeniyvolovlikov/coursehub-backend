import { ApiPropertyOptional } from '@nestjs/swagger';

import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class ReviewPageQueryDto {
	@ApiPropertyOptional({ description: 'nextCursor из прошлого ответа' })
	@IsOptional()
	@IsString()
	@MaxLength(100)
	public cursor?: string;

	@ApiPropertyOptional({ description: 'Размер страницы, 1–50', example: 10 })
	@IsOptional()
	@Type(() => Number)
	@IsInt()
	@Min(1)
	@Max(50)
	public limit?: number;

	@ApiPropertyOptional({
		description: 'Только отзывы с этой оценкой',
		minimum: 1,
		maximum: 5,
	})
	@IsOptional()
	@Type(() => Number)
	@IsInt()
	@Min(1)
	@Max(5)
	public rating?: number;

	@ApiPropertyOptional({
		description: 'Только для админа: статус (PENDING — очередь модерации)',
		enum: ['PENDING', 'PUBLISHED', 'HIDDEN'],
	})
	@IsOptional()
	@IsIn(['PENDING', 'PUBLISHED', 'HIDDEN'])
	public status?: 'PENDING' | 'PUBLISHED' | 'HIDDEN';
}
