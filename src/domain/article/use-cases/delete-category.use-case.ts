import { CategoryNotEmptyException } from '../exceptions/category-not-empty.exception';
import { CategoryNotFoundException } from '../exceptions/category-not-found.exception';
import type { IArticleRepository } from '../repositories/article.repository.interface';

export class DeleteCategoryUseCase {
	public constructor(private readonly articleRepository: IArticleRepository) {}

	public async execute(id: string): Promise<void> {
		const category = await this.articleRepository.findCategoryById(id);
		if (!category) {
			throw new CategoryNotFoundException(id);
		}

		// Бизнес-правило явно в domain, а не «случайно» через FK RESTRICT → P2003
		const articlesCount = await this.articleRepository.countByCategory(id);
		if (articlesCount > 0) {
			throw new CategoryNotEmptyException(id, articlesCount);
		}

		await this.articleRepository.deleteCategory(id);
	}
}
