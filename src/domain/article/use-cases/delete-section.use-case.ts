import { SectionNotEmptyException } from '../exceptions/section-not-empty.exception';
import { SectionNotFoundException } from '../exceptions/section-not-found.exception';
import type { IArticleRepository } from '../repositories/article.repository.interface';

export class DeleteSectionUseCase {
	public constructor(private readonly articleRepository: IArticleRepository) {}

	public async execute(id: string): Promise<void> {
		const section = await this.articleRepository.findSectionById(id);
		if (!section) {
			throw new SectionNotFoundException(id);
		}

		// Пустые категории удалятся каскадом вместе с секцией; статьи — никогда
		const articlesCount = await this.articleRepository.countBySection(id);
		if (articlesCount > 0) {
			throw new SectionNotEmptyException(id, articlesCount);
		}

		await this.articleRepository.deleteSection(id);
	}
}
