import type {
	ArticleEntity,
	ArticleInput,
	ArticleListFilters,
	ArticleListResult,
	ArticleUpdateInput,
} from '@domain/article/entities/article.entity';
import type { NavigationSectionEntity } from '@domain/article/entities/navigation-tree.entity';
import type { CategoryEntity, SectionEntity } from '@domain/article/entities/navigation.entity';
import type { IArticleRepository } from '@domain/article/repositories/article.repository.interface';
import type { ArticleCode } from '@domain/shared/curriculum';

import { VersionedJsonCache } from '@infrastructure/redis/versioned-json-cache';

type SectionInput = Omit<SectionEntity, 'id' | 'createdAt' | 'updatedAt'>;
type CategoryInput = Omit<CategoryEntity, 'id' | 'createdAt' | 'updatedAt'>;

const NAVIGATION_TREE_KEY = 'tree';

/**
 * Декоратор репозитория (паттерн Decorator): добавляет кэш дерева навигации,
 * не трогая domain, use-case'ы и Prisma-реализацию. Отключить кэш — убрать обёртку в модуле.
 *
 * Дерево — самый частый и самый тяжёлый публичный запрос (секции → категории → статьи),
 * при этом меняется редко. Инвалидация — на ЛЮБОЙ записи, влияющей на дерево:
 * статьи (title/slug/tags/status/categoryId), секции и категории. Дешевле сбросить
 * лишний раз, чем разбирать, какие поля статьи попадают в навигацию.
 * Связи статья ↔ урок в дерево не входят — их запись кэш не сбрасывает.
 */
export class CachedArticleRepository implements IArticleRepository {
	public constructor(
		private readonly inner: IArticleRepository,
		private readonly navigationCache: VersionedJsonCache,
	) {}

	// --- Кэшируемое чтение ---

	public findNavigationTree(): Promise<NavigationSectionEntity[]> {
		return this.navigationCache.getOrLoad(NAVIGATION_TREE_KEY, () =>
			this.inner.findNavigationTree(),
		);
	}

	// --- Записи: сначала БД, затем инвалидация (только после успеха) ---

	public async create(data: ArticleInput): Promise<ArticleEntity> {
		return this.invalidateAfter(this.inner.create(data));
	}

	public async update(id: string, data: ArticleUpdateInput): Promise<ArticleEntity> {
		return this.invalidateAfter(this.inner.update(id, data));
	}

	public async delete(id: string): Promise<void> {
		return this.invalidateAfter(this.inner.delete(id));
	}

	public async createSection(data: SectionInput): Promise<SectionEntity> {
		return this.invalidateAfter(this.inner.createSection(data));
	}

	public async updateSection(
		id: string,
		data: Partial<SectionInput>,
	): Promise<SectionEntity> {
		return this.invalidateAfter(this.inner.updateSection(id, data));
	}

	public async deleteSection(id: string): Promise<void> {
		return this.invalidateAfter(this.inner.deleteSection(id));
	}

	public async createCategory(data: CategoryInput): Promise<CategoryEntity> {
		return this.invalidateAfter(this.inner.createCategory(data));
	}

	public async updateCategory(
		id: string,
		data: Partial<CategoryInput>,
	): Promise<CategoryEntity> {
		return this.invalidateAfter(this.inner.updateCategory(id, data));
	}

	public async deleteCategory(id: string): Promise<void> {
		return this.invalidateAfter(this.inner.deleteCategory(id));
	}

	// --- Остальное чтение — без кэша, прямая делегация ---

	public findById(id: string): Promise<ArticleEntity | null> {
		return this.inner.findById(id);
	}

	public findBySlug(slug: string): Promise<ArticleEntity | null> {
		return this.inner.findBySlug(slug);
	}

	public findByCode(code: ArticleCode): Promise<ArticleEntity | null> {
		return this.inner.findByCode(code);
	}

	public findAll(filters: ArticleListFilters): Promise<ArticleListResult> {
		return this.inner.findAll(filters);
	}

	public countByCategory(categoryId: string): Promise<number> {
		return this.inner.countByCategory(categoryId);
	}

	public countBySection(sectionId: string): Promise<number> {
		return this.inner.countBySection(sectionId);
	}

	public findSectionById(id: string): Promise<SectionEntity | null> {
		return this.inner.findSectionById(id);
	}

	public findSectionByTitle(title: string): Promise<SectionEntity | null> {
		return this.inner.findSectionByTitle(title);
	}

	public findCategoryById(id: string): Promise<CategoryEntity | null> {
		return this.inner.findCategoryById(id);
	}

	public findCategoryByTitleAndSection(
		title: string,
		sectionId: string,
	): Promise<CategoryEntity | null> {
		return this.inner.findCategoryByTitleAndSection(title, sectionId);
	}

	private async invalidateAfter<T>(write: Promise<T>): Promise<T> {
		// Если запись упала — исключение уходит дальше, кэш не трогаем
		const result = await write;
		await this.navigationCache.invalidate(); // fail-open: не бросает
		return result;
	}
}
