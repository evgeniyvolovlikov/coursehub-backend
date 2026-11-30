import type { UserRole } from '@domain/user/entities/user.entity';

import type { ArticleEntity } from '../entities/article.entity';
import { ArticleNotFoundException } from '../exceptions/article-not-found.exception';
import type { IArticleRepository } from '../repositories/article.repository.interface';

export class GetArticleByIdUseCase {
	public constructor(private readonly articleRepository: IArticleRepository) {}

	public async execute(
		id: string,
		userId?: string,
		userRole?: UserRole,
	): Promise<ArticleEntity> {
		const article = await this.articleRepository.findById(id);
		if (!article) throw new ArticleNotFoundException(id);

		const canSeeUnpublished = userRole === 'ADMIN' || article.authorId === userId;
		if (article.status !== 'PUBLISHED' && !canSeeUnpublished) {
			// 404, а не 403: 403 подтверждал существование черновика (перебор UUID → утечка информации)
			throw new ArticleNotFoundException(id);
		}

		return article;
	}
}
