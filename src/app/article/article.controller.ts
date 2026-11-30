import {
	Body,
	Controller,
	Delete,
	Get,
	HttpCode,
	HttpStatus,
	Param,
	ParseUUIDPipe,
	Patch,
	Post,
	Query,
	UseGuards,
} from '@nestjs/common';
import {
	ApiBadRequestResponse,
	ApiBearerAuth,
	ApiConflictResponse,
	ApiCreatedResponse,
	ApiForbiddenResponse,
	ApiNoContentResponse,
	ApiNotFoundResponse,
	ApiOkResponse,
	ApiOperation,
	ApiTags,
} from '@nestjs/swagger';

import { CurrentUser } from '@app/auth/decorators/current-user.decorator';
import { Public } from '@app/auth/decorators/public.decorator';
import { Roles } from '@app/auth/decorators/roles.decorator';
import { OptionalJwtAuthGuard } from '@app/auth/guards/optional-jwt-auth.guard';
import { RolesGuard } from '@app/auth/guards/roles.guard';
import type { JwtPayload } from '@app/auth/strategies/jwt.strategy';

import type { ArticleEntity, ArticleListResult } from '@domain/article/entities/article.entity';
import type { NavigationSectionEntity } from '@domain/article/entities/navigation-tree.entity';
import { CreateArticleUseCase } from '@domain/article/use-cases/create-article.use-case';
import { DeleteArticleUseCase } from '@domain/article/use-cases/delete-article.use-case';
import { GetArticleByIdUseCase } from '@domain/article/use-cases/get-article-by-id.use-case';
import { GetArticlesUseCase } from '@domain/article/use-cases/get-articles.use-case';
import { GetNavigationTreeUseCase } from '@domain/article/use-cases/get-navigation-tree.use-case';
import { UpdateArticleUseCase } from '@domain/article/use-cases/update-article.use-case';
import type { ArticleCurriculum } from '@domain/curriculum/entities/curriculum.entity';
import { GetArticleCurriculumUseCase } from '@domain/curriculum/use-cases/get-article-curriculum.use-case';

import { CreateArticleDto } from './dto/create-article.dto';
import { GetArticlesQueryDto } from './dto/get-articles-query.dto';
import { UpdateArticleDto } from './dto/update-article.dto';

/** Статья + уроки и вычисленные модули (блок «Где в курсе» шаблона статьи) */
export type ArticleDetailResponse = ArticleEntity & ArticleCurriculum;

@ApiTags('Articles')
@Controller('articles')
export class ArticleController {
	public constructor(
		private readonly createArticleUseCase: CreateArticleUseCase,
		private readonly getArticleByIdUseCase: GetArticleByIdUseCase,
		private readonly getArticlesUseCase: GetArticlesUseCase,
		private readonly updateArticleUseCase: UpdateArticleUseCase,
		private readonly deleteArticleUseCase: DeleteArticleUseCase,
		private readonly getNavigationTreeUseCase: GetNavigationTreeUseCase,
		private readonly getArticleCurriculumUseCase: GetArticleCurriculumUseCase,
	) {}

	// @ApiQuery убраны: параметры описаны через @ApiPropertyOptional в DTO (одно описание вместо двух)
	@Get()
	@Public()
	@UseGuards(OptionalJwtAuthGuard)
	@ApiOperation({
		summary: 'Get articles list',
		description:
			'Пагинированный список (без blocks/description). Не-админ видит только PUBLISHED',
	})
	@ApiOkResponse({ description: 'List of articles with total count', type: Object })
	public async getArticles(
		@Query() query: GetArticlesQueryDto,
		@CurrentUser() user?: JwtPayload,
	): Promise<ArticleListResult> {
		return this.getArticlesUseCase.execute(
			{
				status: query.status,
				categoryId: query.categoryId,
				limit: query.limit,
				offset: query.offset,
			},
			user?.role,
		);
	}

	@Public()
	@Get('navigation-tree')
	@ApiOperation({
		summary: 'Get navigation tree',
		description: 'Returns full navigation tree: sections → categories → articles',
	})
	@ApiOkResponse({ description: 'Navigation tree', type: Object })
	public async getNavigationTree(): Promise<NavigationSectionEntity[]> {
		return this.getNavigationTreeUseCase.execute();
	}

	@Get(':id')
	@Public()
	@UseGuards(OptionalJwtAuthGuard)
	@ApiOperation({
		summary: 'Get article by ID',
		description:
			'Неопубликованные статьи доступны только автору и ADMIN (иначе 404). ' +
			'lessons и modules — уроки статьи и модули, вычисленные по их номерам',
	})
	@ApiOkResponse({ description: 'Article found', type: Object })
	@ApiNotFoundResponse({ description: 'Article not found' })
	public async getArticle(
		@Param('id', ParseUUIDPipe) id: string,
		@CurrentUser() user?: JwtPayload,
	): Promise<ArticleDetailResponse> {
		// Сначала проверка доступа к статье: уроки черновика не должны утекать
		const article = await this.getArticleByIdUseCase.execute(id, user?.sub, user?.role);
		const curriculum = await this.getArticleCurriculumUseCase.execute(
			id,
			user?.role === 'ADMIN',
		);
		return { ...article, ...curriculum };
	}

	// JwtAuthGuard глобальный: здесь нужен только RolesGuard
	@Post()
	@HttpCode(HttpStatus.CREATED)
	@UseGuards(RolesGuard)
	@Roles('ADMIN')
	@ApiBearerAuth('access-token')
	@ApiOperation({
		summary: 'Create article',
		description:
			'ADMIN only. Код статьи (kind + kindNumber) необязателен; уроки привязываются ' +
			'отдельно: PUT /articles/:id/lessons',
	})
	@ApiCreatedResponse({ description: 'Article created', type: Object })
	@ApiBadRequestResponse({ description: 'Код статьи задан не парой' })
	@ApiConflictResponse({ description: 'Article with this slug or code already exists' })
	@ApiForbiddenResponse({ description: 'ADMIN role required' })
	public async createArticle(
		@Body() dto: CreateArticleDto,
		@CurrentUser() user: JwtPayload,
	): Promise<ArticleEntity> {
		return this.createArticleUseCase.execute({
			...dto,
			authorId: user.sub,
			kind: dto.kind ?? null,
			kindNumber: dto.kindNumber ?? null,
			priority: dto.priority ?? null,
		});
	}

	@Patch(':id')
	@UseGuards(RolesGuard)
	@Roles('ADMIN')
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'Update article', description: 'ADMIN only' })
	@ApiOkResponse({ description: 'Article updated', type: Object })
	@ApiBadRequestResponse({ description: 'Код статьи задан не парой' })
	@ApiNotFoundResponse({ description: 'Article not found' })
	@ApiConflictResponse({ description: 'Article with this slug or code already exists' })
	@ApiForbiddenResponse({ description: 'Access denied' })
	public async updateArticle(
		@Param('id', ParseUUIDPipe) id: string,
		@Body() dto: UpdateArticleDto,
		@CurrentUser() user: JwtPayload,
	): Promise<ArticleEntity> {
		// JwtPayload.role уже UserRole — касты `as 'USER' | 'ADMIN'` не нужны
		return this.updateArticleUseCase.execute(id, dto, user.sub, user.role);
	}

	@Delete(':id')
	@HttpCode(HttpStatus.NO_CONTENT)
	@UseGuards(RolesGuard)
	@Roles('ADMIN')
	@ApiBearerAuth('access-token')
	@ApiOperation({ summary: 'Delete article', description: 'ADMIN only' })
	@ApiNoContentResponse({ description: 'Article deleted' })
	@ApiNotFoundResponse({ description: 'Article not found' })
	@ApiForbiddenResponse({ description: 'Access denied' })
	public async deleteArticle(
		@Param('id', ParseUUIDPipe) id: string,
		@CurrentUser() user: JwtPayload,
	): Promise<void> {
		await this.deleteArticleUseCase.execute(id, user.sub, user.role);
	}
}
