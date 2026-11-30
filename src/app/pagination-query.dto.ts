import { ApiPropertyOptional } from '@nestjs/swagger';

import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export const DEFAULT_PAGE_LIMIT = 10;
export const MAX_PAGE_LIMIT = 100;
// OFFSET N заставляет PostgreSQL прочитать и отбросить N строк: ограничиваем глубину,
// чтобы ?offset=10000000 не превращался в дешёвую DoS-атаку на БД
export const MAX_PAGE_OFFSET = 10_000;

export class PaginationQueryDto {
	@ApiPropertyOptional({ minimum: 1, maximum: MAX_PAGE_LIMIT, default: DEFAULT_PAGE_LIMIT })
	@IsOptional()
	@Type(() => Number)
	@IsInt()
	@Min(1)
	@Max(MAX_PAGE_LIMIT)
	public limit: number = DEFAULT_PAGE_LIMIT;

	@ApiPropertyOptional({ minimum: 0, maximum: MAX_PAGE_OFFSET, default: 0 })
	@IsOptional()
	@Type(() => Number)
	@IsInt()
	@Min(0)
	@Max(MAX_PAGE_OFFSET)
	public offset = 0;
}
