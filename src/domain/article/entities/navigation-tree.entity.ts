import type { ArticleTag } from './article.entity';

export interface NavigationArticleEntity {
	id: string;
	title: string;
	slug: string;
	tag?: ArticleTag;
}

export interface NavigationCategoryEntity {
	id: string;
	title: string;
	children: NavigationArticleEntity[];
}

export interface NavigationSectionEntity {
	id: string;
	title: string;
	items: NavigationCategoryEntity[];
}
