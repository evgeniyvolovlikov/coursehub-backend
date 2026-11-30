import { Injectable } from '@nestjs/common';

import { type Article, Prisma } from '@prisma/client';

import type {
	ArticleContentBlock,
	ArticleEntity,
	ArticleImage,
	ArticleInput,
	ArticleLevel,
	ArticleListFilters,
	ArticleListItem,
	ArticleListResult,
	ArticlePriority,
	ArticleStatus,
	ArticleTag,
	ArticleUpdateInput,
	SeoMetadata,
} from '@domain/article/entities/article.entity';
import type { NavigationSectionEntity } from '@domain/article/entities/navigation-tree.entity';
import type { CategoryEntity, SectionEntity } from '@domain/article/entities/navigation.entity';
import type { IArticleRepository } from '@domain/article/repositories/article.repository.interface';
import {
	type ArticleCode,
	type ArticleKind,
	formatArticleCode,
} from '@domain/shared/curriculum';

import { PrismaService } from '../../database/prisma.service';

// Явная проекция для списков: тяжёлые JSON-колонки blocks/description не читаются с диска
// и не гоняются по сети. Раньше findMany тянул ВСЁ + лишний JOIN author/profile, результат которого выбрасывался.
const ARTICLE_LIST_SELECT = {
	id: true,
	slug: true,
	title: true,
	leadText: true,
	problemId: true,
	authorId: true,
	categoryId: true,
	tags: true,
	status: true,
	level: true,
	coverImage: true,
	readingTimeMinutes: true,
	seo: true,
	kind: true,
	kindNumber: true,
	priority: true,
	createdAt: true,
	updatedAt: true,
} satisfies Prisma.ArticleSelect;

type ArticleListRecord = Prisma.ArticleGetPayload<{ select: typeof ARTICLE_LIST_SELECT }>;

const EMPTY_SEO: SeoMetadata = { keywords: [] };

@Injectable()
export class PrismaArticleRepository implements IArticleRepository {
	public constructor(private readonly prisma: PrismaService) {}

	// --- Mapping (DRY: общая часть для полной сущности и элемента списка) ---

	private mapListItem(record: ArticleListRecord): ArticleListItem {
		const kind = (record.kind as ArticleKind | null) ?? null;
		const kindNumber = record.kindNumber ?? null;
		return {
			id: record.id,
			slug: record.slug,
			title: record.title,
			leadText: record.leadText,
			problemId: record.problemId,
			authorId: record.authorId,
			categoryId: record.categoryId,
			tags: record.tags as ArticleTag[],
			status: record.status as ArticleStatus,
			level: record.level as ArticleLevel,
			coverImage: (record.coverImage as ArticleImage | null) ?? null,
			readingTimeMinutes: record.readingTimeMinutes,
			seo: (record.seo as unknown as SeoMetadata | null) ?? EMPTY_SEO,
			kind,
			kindNumber,
			priority: (record.priority as ArticlePriority | null) ?? null,
			// CHECK в БД гарантирует пару: оба поля заданы или оба NULL
			code:
				kind !== null && kindNumber !== null
					? formatArticleCode({ kind, kindNumber })
					: null,
			createdAt: record.createdAt,
			updatedAt: record.updatedAt,
		};
	}

	private mapToEntity(record: Article): ArticleEntity {
		return {
			...this.mapListItem(record),
			description: record.description,
			blocks: (record.blocks as unknown as ArticleContentBlock[] | null) ?? [],
		};
	}

	private toJsonInput(value: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull {
		return value === null || value === undefined
			? Prisma.JsonNull
			: (value as Prisma.InputJsonValue);
	}

	// --- Articles ---

	public async findById(id: string): Promise<ArticleEntity | null> {
		const record = await this.prisma.article.findUnique({ where: { id } });
		return record ? this.mapToEntity(record) : null;
	}

	public async findBySlug(slug: string): Promise<ArticleEntity | null> {
		const record = await this.prisma.article.findUnique({ where: { slug } });
		return record ? this.mapToEntity(record) : null;
	}

	public async findByCode(code: ArticleCode): Promise<ArticleEntity | null> {
		// findFirst, а не findUnique: составной уникальный ключ на nullable-колонках
		const record = await this.prisma.article.findFirst({
			where: { kind: code.kind, kindNumber: code.kindNumber },
		});
		return record ? this.mapToEntity(record) : null;
	}

	public async findAll(filters: ArticleListFilters): Promise<ArticleListResult> {
		const where: Prisma.ArticleWhereInput = {
			...(filters.status ? { status: filters.status } : {}),
			...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
		};

		// Одна транзакция = согласованные items и total (один snapshot)
		const [items, total] = await this.prisma.$transaction([
			this.prisma.article.findMany({
				where,
				select: ARTICLE_LIST_SELECT,
				take: filters.limit,
				skip: filters.offset,
				// id как tie-breaker: стабильная пагинация при одинаковом createdAt
				orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
			}),
			this.prisma.article.count({ where }),
		]);

		return { items: items.map((item) => this.mapListItem(item)), total };
	}

	public async create(data: ArticleInput): Promise<ArticleEntity> {
		const { coverImage, seo, blocks, ...rest } = data;
		const record = await this.prisma.article.create({
			data: {
				...rest,
				coverImage: this.toJsonInput(coverImage),
				seo: seo as unknown as Prisma.InputJsonValue,
				blocks: blocks as unknown as Prisma.InputJsonValue,
			},
		});
		return this.mapToEntity(record);
	}

	public async update(id: string, data: ArticleUpdateInput): Promise<ArticleEntity> {
		const { coverImage, seo, blocks, ...rest } = data;
		const record = await this.prisma.article.update({
			where: { id },
			data: {
				...rest,
				...(coverImage !== undefined
					? { coverImage: this.toJsonInput(coverImage) }
					: {}),
				...(seo !== undefined ? { seo: seo as unknown as Prisma.InputJsonValue } : {}),
				...(blocks !== undefined
					? { blocks: blocks as unknown as Prisma.InputJsonValue }
					: {}),
			},
		});
		return this.mapToEntity(record);
	}

	public async delete(id: string): Promise<void> {
		await this.prisma.article.delete({ where: { id } });
	}

	public async countByCategory(categoryId: string): Promise<number> {
		return this.prisma.article.count({ where: { categoryId } });
	}

	public async countBySection(sectionId: string): Promise<number> {
		return this.prisma.article.count({ where: { category: { sectionId } } });
	}

	// --- Navigation ---

	public async findNavigationTree(): Promise<NavigationSectionEntity[]> {
		// Один запрос с вложенными include (Prisma батчит по уровням), без N+1.
		// Кандидат на кэширование в Redis с инвалидацией при изменении статей/навигации.
		const sections = await this.prisma.section.findMany({
			orderBy: { orderIndex: 'asc' },
			select: {
				id: true,
				title: true,
				categories: {
					orderBy: { orderIndex: 'asc' },
					select: {
						id: true,
						title: true,
						articles: {
							select: { id: true, title: true, slug: true, tags: true },
							where: { status: 'PUBLISHED' },
							orderBy: { createdAt: 'asc' },
						},
					},
				},
			},
		});

		return sections.map((section) => ({
			id: section.id,
			title: section.title,
			items: section.categories.map((category) => ({
				id: category.id,
				title: category.title,
				children: category.articles.map((article) => ({
					id: article.id,
					title: article.title,
					slug: article.slug,
					...(article.tags[0] ? { tag: article.tags[0] as ArticleTag } : {}),
				})),
			})),
		}));
	}

	public async findSectionById(id: string): Promise<SectionEntity | null> {
		return this.prisma.section.findUnique({ where: { id } });
	}

	public async findSectionByTitle(title: string): Promise<SectionEntity | null> {
		return this.prisma.section.findUnique({ where: { title } });
	}

	public async createSection(
		data: Omit<SectionEntity, 'id' | 'createdAt' | 'updatedAt'>,
	): Promise<SectionEntity> {
		return this.prisma.section.create({ data });
	}

	public async updateSection(
		id: string,
		data: Partial<Omit<SectionEntity, 'id' | 'createdAt' | 'updatedAt'>>,
	): Promise<SectionEntity> {
		return this.prisma.section.update({ where: { id }, data });
	}

	public async deleteSection(id: string): Promise<void> {
		await this.prisma.section.delete({ where: { id } });
	}

	public async findCategoryById(id: string): Promise<CategoryEntity | null> {
		return this.prisma.category.findUnique({ where: { id } });
	}

	public async findCategoryByTitleAndSection(
		title: string,
		sectionId: string,
	): Promise<CategoryEntity | null> {
		return this.prisma.category.findUnique({
			where: { title_sectionId: { title, sectionId } },
		});
	}

	public async createCategory(
		data: Omit<CategoryEntity, 'id' | 'createdAt' | 'updatedAt'>,
	): Promise<CategoryEntity> {
		return this.prisma.category.create({ data });
	}

	public async updateCategory(
		id: string,
		data: Partial<Omit<CategoryEntity, 'id' | 'createdAt' | 'updatedAt'>>,
	): Promise<CategoryEntity> {
		return this.prisma.category.update({ where: { id }, data });
	}

	public async deleteCategory(id: string): Promise<void> {
		await this.prisma.category.delete({ where: { id } });
	}
}
