import type { ArticleCode } from '@domain/shared/curriculum';

import type {
	ArticleEntity,
	ArticleInput,
	ArticleListFilters,
	ArticleListResult,
	ArticleUpdateInput,
} from '../entities/article.entity';
import type { NavigationSectionEntity } from '../entities/navigation-tree.entity';
import type { CategoryEntity, SectionEntity } from '../entities/navigation.entity';

type SectionInput = Omit<SectionEntity, 'id' | 'createdAt' | 'updatedAt'>;
type CategoryInput = Omit<CategoryEntity, 'id' | 'createdAt' | 'updatedAt'>;

// Токен перенесён в @domain/shared/repository-tokens (был продублирован здесь и там)
export interface IArticleRepository {
	// --- Articles ---
	findById(id: string): Promise<ArticleEntity | null>;
	findBySlug(slug: string): Promise<ArticleEntity | null>;
	findByCode(code: ArticleCode): Promise<ArticleEntity | null>;
	findAll(filters: ArticleListFilters): Promise<ArticleListResult>;
	create(data: ArticleInput): Promise<ArticleEntity>;
	update(id: string, data: ArticleUpdateInput): Promise<ArticleEntity>;
	delete(id: string): Promise<void>;
	countByCategory(categoryId: string): Promise<number>;
	countBySection(sectionId: string): Promise<number>;

	// --- Navigation ---
	findNavigationTree(): Promise<NavigationSectionEntity[]>;

	findSectionById(id: string): Promise<SectionEntity | null>;
	findSectionByTitle(title: string): Promise<SectionEntity | null>;
	createSection(data: SectionInput): Promise<SectionEntity>;
	updateSection(id: string, data: Partial<SectionInput>): Promise<SectionEntity>;
	deleteSection(id: string): Promise<void>;

	findCategoryById(id: string): Promise<CategoryEntity | null>;
	findCategoryByTitleAndSection(
		title: string,
		sectionId: string,
	): Promise<CategoryEntity | null>;
	createCategory(data: CategoryInput): Promise<CategoryEntity>;
	updateCategory(id: string, data: Partial<CategoryInput>): Promise<CategoryEntity>;
	deleteCategory(id: string): Promise<void>;
}
