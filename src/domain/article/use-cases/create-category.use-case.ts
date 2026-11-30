import type { CategoryEntity } from '../entities/navigation.entity';
import { CategoryAlreadyExistsException } from '../exceptions/category-already-exists.exception';
import { SectionNotFoundException } from '../exceptions/section-not-found.exception';
import type { IArticleRepository } from '../repositories/article.repository.interface';

export class CreateCategoryUseCase {
	public constructor(private readonly articleRepository: IArticleRepository) {}

	public async execute(payload: {
		title: string;
		sectionId: string;
		orderIndex?: number;
	}): Promise<CategoryEntity> {
		const section = await this.articleRepository.findSectionById(payload.sectionId);
		if (!section) {
			throw new SectionNotFoundException(payload.sectionId);
		}

		const existingCategory = await this.articleRepository.findCategoryByTitleAndSection(
			payload.title,
			payload.sectionId,
		);
		if (existingCategory) {
			throw new CategoryAlreadyExistsException(payload.title);
		}

		return this.articleRepository.createCategory({
			title: payload.title,
			sectionId: payload.sectionId,
			orderIndex: payload.orderIndex ?? 0,
		});
	}
}
