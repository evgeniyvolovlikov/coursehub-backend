import type { UserRole } from '@domain/user/entities/user.entity';

import { AccessDeniedException } from '../exceptions/access-denied.exception';
import { ArticleNotFoundException } from '../exceptions/article-not-found.exception';
import type { IArticleRepository } from '../repositories/article.repository.interface';

export class DeleteArticleUseCase {
	public constructor(private readonly articleRepository: IArticleRepository) {}

	public async execute(id: string, userId: string, userRole: UserRole): Promise<void> {
		const article = await this.articleRepository.findById(id);
		if (!article) throw new ArticleNotFoundException(id);

		if (article.authorId !== userId && userRole !== 'ADMIN') {
			throw new AccessDeniedException();
		}

		await this.articleRepository.delete(id);
	}
}
