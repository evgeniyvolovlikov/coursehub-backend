import { ApiPropertyOptional } from '@nestjs/swagger';

import { IsIn, IsOptional, IsUUID } from 'class-validator';

import { PaginationQueryDto } from '@app/pagination-query.dto';

import type { ArticleStatus } from '@domain/article/entities/article.entity';

const ARTICLE_STATUSES: ArticleStatus[] = ['DRAFT', 'ARCHIVED', 'PUBLISHED'];

export class GetArticlesQueryDto extends PaginationQueryDto {
	@ApiPropertyOptional({
		enum: ARTICLE_STATUSES,
		description: 'Учитывается только для ADMIN',
	})
	@IsOptional()
	@IsIn(ARTICLE_STATUSES)
	public status?: ArticleStatus;

	@ApiPropertyOptional({ format: 'uuid' })
	@IsOptional()
	@IsUUID()
	public categoryId?: string;
}
