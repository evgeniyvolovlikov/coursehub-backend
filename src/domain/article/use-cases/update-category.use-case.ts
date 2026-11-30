import type { CategoryEntity } from '../entities/navigation.entity';
import { CategoryAlreadyExistsException } from '../exceptions/category-already-exists.exception';
import { CategoryNotFoundException } from '../exceptions/category-not-found.exception';
import { SectionNotFoundException } from '../exceptions/section-not-found.exception';
import type { IArticleRepository } from '../repositories/article.repository.interface';

export class UpdateCategoryUseCase {
	public constructor(private readonly articleRepository: IArticleRepository) {}

	public async execute(
		id: string,
		data: Partial<Omit<CategoryEntity, 'id' | 'createdAt' | 'updatedAt'>>,
	): Promise<CategoryEntity> {
		const category = await this.articleRepository.findCategoryById(id);
		if (!category) {
			throw new CategoryNotFoundException(id);
		}

		const targetSectionId = data.sectionId ?? category.sectionId;
		const targetTitle = data.title ?? category.title;

		if (data.sectionId && data.sectionId !== category.sectionId) {
			const section = await this.articleRepository.findSectionById(data.sectionId);
			if (!section) {
				throw new SectionNotFoundException(data.sectionId);
			}
		}

		if (targetTitle !== category.title || targetSectionId !== category.sectionId) {
			const existing = await this.articleRepository.findCategoryByTitleAndSection(
				targetTitle,
				targetSectionId,
			);
			if (existing) {
				throw new CategoryAlreadyExistsException(targetTitle);
			}
		}

		return this.articleRepository.updateCategory(id, data);
	}
}
