import type { NavigationSectionEntity } from '../entities/navigation-tree.entity';
import type { IArticleRepository } from '../repositories/article.repository.interface';

export class GetNavigationTreeUseCase {
	public constructor(private readonly articleRepository: IArticleRepository) {}

	public async execute(): Promise<NavigationSectionEntity[]> {
		return this.articleRepository.findNavigationTree();
	}
}
