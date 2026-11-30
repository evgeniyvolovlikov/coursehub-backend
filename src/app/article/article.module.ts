import { Module } from '@nestjs/common';

import type { Redis } from 'ioredis';

import type { IArticleRepository } from '@domain/article/repositories/article.repository.interface';
import { CreateArticleUseCase } from '@domain/article/use-cases/create-article.use-case';
import { CreateCategoryUseCase } from '@domain/article/use-cases/create-category.use-case';
import { CreateSectionUseCase } from '@domain/article/use-cases/create-section.use-case';
import { DeleteArticleUseCase } from '@domain/article/use-cases/delete-article.use-case';
import { DeleteCategoryUseCase } from '@domain/article/use-cases/delete-category.use-case';
import { DeleteSectionUseCase } from '@domain/article/use-cases/delete-section.use-case';
import { GetArticleByIdUseCase } from '@domain/article/use-cases/get-article-by-id.use-case';
import { GetArticlesUseCase } from '@domain/article/use-cases/get-articles.use-case';
import { GetNavigationTreeUseCase } from '@domain/article/use-cases/get-navigation-tree.use-case';
import { UpdateArticleUseCase } from '@domain/article/use-cases/update-article.use-case';
import { UpdateCategoryUseCase } from '@domain/article/use-cases/update-category.use-case';
import { UpdateSectionUseCase } from '@domain/article/use-cases/update-section.use-case';
import { ARTICLE_REPOSITORY_TOKEN } from '@domain/shared/repository-tokens';

import { CachedArticleRepository } from '@infrastructure/article/repositories/cached-article.repository';
import { PrismaArticleRepository } from '@infrastructure/article/repositories/prisma-article.repository';
import { REDIS_CLIENT } from '@infrastructure/redis/redis.constants';
import { VersionedJsonCache } from '@infrastructure/redis/versioned-json-cache';

import { AppConfig } from '@shared/config/app-config.service';

import { provideUseCase } from '../app.providers';
import { CurriculumModule } from '../curriculum/curriculum.module';
import { ArticleController } from './article.controller';
import { NavigationController } from './navigation.controller';

// Ключи в Redis: navigation:version, navigation:tree:v<N>
const NAVIGATION_CACHE_NAMESPACE = 'navigation';

// Список use-case'ов, зависящих только от репозитория: регистрация в одну строку
const ARTICLE_USE_CASES: (new (repository: IArticleRepository) => unknown)[] = [
	CreateArticleUseCase,
	GetArticlesUseCase,
	GetArticleByIdUseCase,
	UpdateArticleUseCase,
	DeleteArticleUseCase,
	GetNavigationTreeUseCase,
	CreateSectionUseCase,
	UpdateSectionUseCase,
	DeleteSectionUseCase,
	CreateCategoryUseCase,
	UpdateCategoryUseCase,
	DeleteCategoryUseCase,
];

@Module({
	// CurriculumModule: уроки и модули статьи в GET /articles/:id
	imports: [CurriculumModule],
	controllers: [ArticleController, NavigationController],
	providers: [
		PrismaArticleRepository,
		{
			// Use-case'ы получают репозиторий с кэшем навигации; Prisma-реализация не знает о Redis
			provide: ARTICLE_REPOSITORY_TOKEN,
			useFactory: (
				prismaRepository: PrismaArticleRepository,
				redis: Redis,
				config: AppConfig,
			): IArticleRepository =>
				new CachedArticleRepository(
					prismaRepository,
					new VersionedJsonCache(redis, {
						namespace: NAVIGATION_CACHE_NAMESPACE,
						ttlMs: config.cache.navigationTtlMs,
						opTimeoutMs: config.cache.opTimeoutMs,
					}),
				),
			inject: [PrismaArticleRepository, REDIS_CLIENT, AppConfig],
		},
		// Удалён provideUseCase(GetArticlesQueryDto, …): DTO был зарегистрирован как провайдер
		// и инстанцировался с репозиторием в конструкторе — бессмысленный объект в DI-контейнере
		...ARTICLE_USE_CASES.map((UseCase) =>
			provideUseCase(UseCase, ARTICLE_REPOSITORY_TOKEN),
		),
	],
})
export class ArticleModule {}
