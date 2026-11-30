import { type ArticleCode, formatArticleCode } from '@domain/shared/curriculum';

import type {
	ArticleEntity,
	ArticleInput,
	ArticleListFilters,
	ArticleListResult,
	ArticleUpdateInput,
} from '../entities/article.entity';
import type { NavigationSectionEntity } from '../entities/navigation-tree.entity';
import type { CategoryEntity, SectionEntity } from '../entities/navigation.entity';
import type { IArticleRepository } from '../repositories/article.repository.interface';

const notUsed = (method: string): never => {
	throw new Error(`InMemoryArticleRepository.${method} не используется в тестах`);
};

const AT = new Date('2026-10-18T00:00:00.000Z');

type SectionInput = Omit<SectionEntity, 'id' | 'createdAt' | 'updatedAt'>;
type CategoryInput = Omit<CategoryEntity, 'id' | 'createdAt' | 'updatedAt'>;
export const CATEGORY_ID = 'category-signals';

const withCode = (article: Omit<ArticleEntity, 'code'>): ArticleEntity => ({
	...article,
	code:
		article.kind !== null && article.kindNumber !== null
			? formatArticleCode({ kind: article.kind, kindNumber: article.kindNumber })
			: null,
});

export function articleInput(overrides: Partial<ArticleInput> = {}): ArticleInput {
	return {
		slug: 'linked-signal',
		title: 'linkedSignal',
		leadText: 'Состояние, зависящее от источника',
		description: 'Описание',
		problemId: null,
		authorId: 'admin',
		categoryId: CATEGORY_ID,
		tags: ['THEORY'],
		status: 'PUBLISHED',
		level: 'BEGINNER',
		coverImage: null,
		readingTimeMinutes: 5,
		seo: { keywords: [] },
		blocks: [],
		kind: null,
		kindNumber: null,
		priority: null,
		...overrides,
	};
}

/** Репозиторий статей в памяти: операции, нужные use-case'ам статей и seed */
export class InMemoryArticleRepository implements IArticleRepository {
	public readonly articles = new Map<string, ArticleEntity>();
	public readonly sections = new Map<string, SectionEntity>();
	public readonly categories = new Map<string, CategoryEntity>();
	private seq = 0;

	public constructor() {
		// Категория по умолчанию для articleInput()
		this.categories.set(CATEGORY_ID, {
			id: CATEGORY_ID,
			title: 'Signals',
			sectionId: 'angular',
			orderIndex: 0,
			createdAt: AT,
			updatedAt: AT,
		});
	}

	public seed(input: ArticleInput, id = `article-${++this.seq}`): ArticleEntity {
		const article = withCode({ ...input, id, createdAt: AT, updatedAt: AT });
		this.articles.set(id, article);
		return article;
	}

	public async findById(id: string): Promise<ArticleEntity | null> {
		return this.articles.get(id) ?? null;
	}

	public async findBySlug(slug: string): Promise<ArticleEntity | null> {
		return [...this.articles.values()].find((a) => a.slug === slug) ?? null;
	}

	public async findByCode(code: ArticleCode): Promise<ArticleEntity | null> {
		return (
			[...this.articles.values()].find(
				(a) => a.kind === code.kind && a.kindNumber === code.kindNumber,
			) ?? null
		);
	}

	public async create(data: ArticleInput): Promise<ArticleEntity> {
		return this.seed(data);
	}

	public async update(id: string, data: ArticleUpdateInput): Promise<ArticleEntity> {
		const current = this.articles.get(id);
		if (!current) throw new Error('article not found');
		const updated = withCode({ ...current, ...data });
		this.articles.set(id, updated);
		return updated;
	}

	public async findCategoryById(id: string): Promise<CategoryEntity | null> {
		return this.categories.get(id) ?? null;
	}

	public async findAll(filters: ArticleListFilters): Promise<ArticleListResult> {
		const items = [...this.articles.values()].filter(
			(a) =>
				(filters.status === undefined || a.status === filters.status) &&
				(filters.categoryId === undefined || a.categoryId === filters.categoryId),
		);
		return {
			items: items
				.slice(filters.offset, filters.offset + filters.limit)
				.map(({ blocks: _b, description: _d, ...item }) => item),
			total: items.length,
		};
	}

	public async delete(id: string): Promise<void> {
		this.articles.delete(id);
	}

	public async countByCategory(categoryId: string): Promise<number> {
		return [...this.articles.values()].filter((a) => a.categoryId === categoryId).length;
	}

	public async countBySection(sectionId: string): Promise<number> {
		return [...this.articles.values()].filter(
			(a) => this.categories.get(a.categoryId)?.sectionId === sectionId,
		).length;
	}

	public async findNavigationTree(): Promise<NavigationSectionEntity[]> {
		return notUsed('findNavigationTree');
	}

	public async findSectionById(id: string): Promise<SectionEntity | null> {
		return this.sections.get(id) ?? null;
	}

	public async findSectionByTitle(title: string): Promise<SectionEntity | null> {
		return [...this.sections.values()].find((s) => s.title === title) ?? null;
	}

	public async createSection(data: SectionInput): Promise<SectionEntity> {
		const section = {
			...data,
			id: `nav-section-${++this.seq}`,
			createdAt: AT,
			updatedAt: AT,
		};
		this.sections.set(section.id, section);
		return section;
	}

	public async updateSection(
		id: string,
		data: Partial<SectionInput>,
	): Promise<SectionEntity> {
		const current = this.sections.get(id);
		if (!current) throw new Error('section not found');
		const updated = { ...current, ...data };
		this.sections.set(id, updated);
		return updated;
	}

	public async deleteSection(id: string): Promise<void> {
		this.sections.delete(id);
		for (const [categoryId, category] of this.categories) {
			if (category.sectionId === id) this.categories.delete(categoryId); // ON DELETE CASCADE
		}
	}

	public async findCategoryByTitleAndSection(
		title: string,
		sectionId: string,
	): Promise<CategoryEntity | null> {
		return (
			[...this.categories.values()].find(
				(c) => c.title === title && c.sectionId === sectionId,
			) ?? null
		);
	}

	public async createCategory(data: CategoryInput): Promise<CategoryEntity> {
		const category = {
			...data,
			id: `category-${++this.seq}`,
			createdAt: AT,
			updatedAt: AT,
		};
		this.categories.set(category.id, category);
		return category;
	}

	public async updateCategory(
		id: string,
		data: Partial<CategoryInput>,
	): Promise<CategoryEntity> {
		const current = this.categories.get(id);
		if (!current) throw new Error('category not found');
		const updated = { ...current, ...data };
		this.categories.set(id, updated);
		return updated;
	}

	public async deleteCategory(id: string): Promise<void> {
		this.categories.delete(id);
	}
}
