import type { SectionEntity } from '../entities/navigation.entity';
import { SectionAlreadyExistsException } from '../exceptions/section-already-exists.exception';
import { SectionNotFoundException } from '../exceptions/section-not-found.exception';
import type { IArticleRepository } from '../repositories/article.repository.interface';

export class UpdateSectionUseCase {
	public constructor(private readonly articleRepository: IArticleRepository) {}

	public async execute(
		id: string,
		data: Partial<Omit<SectionEntity, 'id' | 'createdAt' | 'updatedAt'>>,
	): Promise<SectionEntity> {
		const section = await this.articleRepository.findSectionById(id);
		if (!section) {
			throw new SectionNotFoundException(id);
		}

		if (data.title && data.title !== section.title) {
			const existing = await this.articleRepository.findSectionByTitle(data.title);
			if (existing) {
				throw new SectionAlreadyExistsException(data.title);
			}
		}

		return this.articleRepository.updateSection(id, data);
	}
}
