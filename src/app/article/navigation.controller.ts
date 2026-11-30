import {
	Body,
	Controller,
	Delete,
	HttpCode,
	HttpStatus,
	Param,
	ParseUUIDPipe,
	Patch,
	Post,
	UseGuards,
} from '@nestjs/common';
import {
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

import { Roles } from '@app/auth/decorators/roles.decorator';
import { JwtAuthGuard } from '@app/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@app/auth/guards/roles.guard';

import type { CategoryEntity, SectionEntity } from '@domain/article/entities/navigation.entity';
import { CreateCategoryUseCase } from '@domain/article/use-cases/create-category.use-case';
import { CreateSectionUseCase } from '@domain/article/use-cases/create-section.use-case';
import { DeleteCategoryUseCase } from '@domain/article/use-cases/delete-category.use-case';
import { DeleteSectionUseCase } from '@domain/article/use-cases/delete-section.use-case';
import { UpdateCategoryUseCase } from '@domain/article/use-cases/update-category.use-case';
import { UpdateSectionUseCase } from '@domain/article/use-cases/update-section.use-case';

import { CreateCategoryDto } from './dto/create-category.dto';
import { CreateSectionDto } from './dto/create-section.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { UpdateSectionDto } from './dto/update-section.dto';

@ApiTags('Navigation')
@ApiBearerAuth('access-token')
@Controller('navigation')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class NavigationController {
	public constructor(
		private readonly createSectionUseCase: CreateSectionUseCase,
		private readonly deleteSectionUseCase: DeleteSectionUseCase,
		private readonly createCategoryUseCase: CreateCategoryUseCase,
		private readonly deleteCategoryUseCase: DeleteCategoryUseCase,
		private readonly updateSectionUseCase: UpdateSectionUseCase,
		private readonly updateCategoryUseCase: UpdateCategoryUseCase,
	) {}

	@Post('sections')
	@HttpCode(HttpStatus.CREATED)
	@ApiOperation({
		summary: 'Create navigation section',
		description: 'Creates a new navigation section. ADMIN only',
	})
	@ApiCreatedResponse({ description: 'Section created', type: Object })
	@ApiForbiddenResponse({ description: 'ADMIN role required' })
	public async createSection(@Body() dto: CreateSectionDto): Promise<SectionEntity> {
		return this.createSectionUseCase.execute(dto);
	}

	@Patch('sections/:id')
	@HttpCode(HttpStatus.OK)
	@ApiOperation({
		summary: 'Update navigation section',
		description: 'Updates an existing navigation section. ADMIN only',
	})
	@ApiOkResponse({ description: 'Section updated', type: Object })
	@ApiNotFoundResponse({ description: 'Section not found' })
	@ApiConflictResponse({ description: 'Section with this title already exists' })
	@ApiForbiddenResponse({ description: 'ADMIN role required' })
	public async updateSection(
		@Param('id', ParseUUIDPipe) id: string,
		@Body() dto: UpdateSectionDto,
	): Promise<SectionEntity> {
		return this.updateSectionUseCase.execute(id, dto);
	}

	@Delete('sections/:id')
	@HttpCode(HttpStatus.NO_CONTENT)
	@ApiOperation({
		summary: 'Delete navigation section',
		description:
			'Deletes a section with its categories. Fails with 409 if any category still contains articles. ADMIN only',
	})
	@ApiNoContentResponse({ description: 'Section deleted' })
	@ApiNotFoundResponse({ description: 'Section not found' })
	@ApiForbiddenResponse({ description: 'ADMIN role required' })
	public async deleteSection(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
		await this.deleteSectionUseCase.execute(id);
	}

	@Post('categories')
	@HttpCode(HttpStatus.CREATED)
	@ApiOperation({
		summary: 'Create navigation category',
		description: 'Creates a new category within a section. ADMIN only',
	})
	@ApiCreatedResponse({ description: 'Category created', type: Object })
	@ApiForbiddenResponse({ description: 'ADMIN role required' })
	public async createCategory(@Body() dto: CreateCategoryDto): Promise<CategoryEntity> {
		return this.createCategoryUseCase.execute(dto);
	}

	@Patch('categories/:id')
	@HttpCode(HttpStatus.OK)
	@ApiOperation({
		summary: 'Update navigation category',
		description: 'Updates an existing category. ADMIN only',
	})
	@ApiOkResponse({ description: 'Category updated', type: Object })
	@ApiNotFoundResponse({ description: 'Category or section not found' })
	@ApiConflictResponse({
		description: 'Category with this title already exists in the section',
	})
	@ApiForbiddenResponse({ description: 'ADMIN role required' })
	public async updateCategory(
		@Param('id', ParseUUIDPipe) id: string,
		@Body() dto: UpdateCategoryDto,
	): Promise<CategoryEntity> {
		return this.updateCategoryUseCase.execute(id, dto);
	}

	@Delete('categories/:id')
	@HttpCode(HttpStatus.NO_CONTENT)
	@ApiOperation({
		summary: 'Delete navigation category',
		description:
			'Deletes a category. Fails with 409 if it still contains articles. ADMIN only',
	})
	@ApiNoContentResponse({ description: 'Category deleted' })
	@ApiNotFoundResponse({ description: 'Category not found' })
	@ApiForbiddenResponse({ description: 'ADMIN role required' })
	public async deleteCategory(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
		await this.deleteCategoryUseCase.execute(id);
	}
}
