import type { SectionEntity } from '../entities/navigation.entity';
import { SectionAlreadyExistsException } from '../exceptions/section-already-exists.exception';
import type { IArticleRepository } from '../repositories/article.repository.interface';

export class CreateSectionUseCase {
	public constructor(private readonly articleRepository: IArticleRepository) {}

	public async execute(payload: {
		title: string;
		orderIndex?: number;
	}): Promise<SectionEntity> {
		const existingSection = await this.articleRepository.findSectionByTitle(payload.title);
		if (existingSection) {
			throw new SectionAlreadyExistsException(payload.title);
		}

		return this.articleRepository.createSection({
			title: payload.title,
			orderIndex: payload.orderIndex ?? 0,
		});
	}
}
