import type { UserRole } from '@domain/user/entities/user.entity';

import type { ArticleListFilters, ArticleListResult } from '../entities/article.entity';
import type { IArticleRepository } from '../repositories/article.repository.interface';

export class GetArticlesUseCase {
	public constructor(private readonly articleRepository: IArticleRepository) {}

	public async execute(
		filters: ArticleListFilters,
		role?: UserRole,
	): Promise<ArticleListResult> {
		// Не-админ видит только опубликованное, какой бы status он ни передал
		return this.articleRepository.findAll({
			...filters,
			status: role === 'ADMIN' ? filters.status : 'PUBLISHED',
		});
	}
}
