import type { BaseEntity } from '@domain/shared/base-entity';
import type { ArticleKind } from '@domain/shared/curriculum';

export type ArticleStatus = 'DRAFT' | 'ARCHIVED' | 'PUBLISHED';
export type ArticleLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
export type ArticleTag =
	| 'THEORY'
	| 'COMPONENT'
	| 'EXAMPLE'
	| 'ALGORITHM'
	| 'STRUCTURE'
	| 'ARCHITECTURE'
	| 'PATTERNS';

/** P1 — к запуску курса, P2 — вместе с модулем первого урока статьи, P3 — по запросам */
export type ArticlePriority = 'P1' | 'P2' | 'P3';
export const ARTICLE_PRIORITIES: readonly ArticlePriority[] = ['P1', 'P2', 'P3'];

export type NoteType = 'INFO' | 'WARNING' | 'ERROR';
export type TextFormat = 'HTML' | 'MARKDOWN';

export interface ArticleImage {
	url: string;
	alt: string;
	caption?: string | null;
}

export interface SeoMetadata {
	description?: string | null;
	keywords: string[];
}

export interface FeatureItem {
	title: string;
	description: string;
}

export interface ArticleContentBlock {
	type: string;
	data: Record<string, unknown>;
}

export interface ArticleEntity extends BaseEntity {
	slug: string;
	title: string;
	leadText: string;
	description: string;
	problemId?: string | null;
	authorId: string;
	categoryId: string;
	tags: ArticleTag[];
	status: ArticleStatus;
	level: ArticleLevel;
	coverImage?: ArticleImage | null;
	readingTimeMinutes: number;
	seo: SeoMetadata;
	blocks: ArticleContentBlock[];
	/** Тип статьи боковой панели (Гл/Шп/Ал/Зд); null — статья без кода */
	kind: ArticleKind | null;
	/** Номер внутри типа (Гл-08 → 8); задаётся только вместе с kind */
	kindNumber: number | null;
	priority: ArticlePriority | null;
	/** Только для чтения: код из kind + kindNumber («Гл-08»), null — статья без кода */
	code: string | null;
}

// Входные типы use-case'ов объявлены в domain: раньше UpdateArticleUseCase импортировал
// UpdateArticleDto из app-слоя (нарушение направления зависимостей Clean Architecture).
// code вычисляется, его нельзя записать.
export type ArticleInput = Omit<ArticleEntity, 'id' | 'createdAt' | 'updatedAt' | 'code'>;
// authorId не меняется через update — смена автора отдельная операция
export type ArticleUpdateInput = Partial<Omit<ArticleInput, 'authorId'>>;

/**
 * Проекция для списков: без blocks/description (до 100 блоков по 50 КБ на статью).
 * Раньше GET /articles?limit=100 мог вернуть сотни мегабайт JSON.
 */
export type ArticleListItem = Omit<ArticleEntity, 'blocks' | 'description'>;

export interface ArticleListFilters {
	status?: ArticleStatus;
	categoryId?: string;
	limit: number;
	offset: number;
}

export interface ArticleListResult {
	items: ArticleListItem[];
	total: number;
}
