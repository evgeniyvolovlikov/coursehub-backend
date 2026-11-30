import { Type } from 'class-transformer';
import {
	ArrayMaxSize,
	IsArray,
	IsIn,
	IsInt,
	IsNotEmpty,
	IsOptional,
	IsString,
	IsUUID,
	IsUrl,
	Matches,
	Max,
	MaxLength,
	Min,
	ValidateNested,
} from 'class-validator';

import {
	ARTICLE_PRIORITIES,
	type ArticleLevel,
	type ArticlePriority,
	type ArticleStatus,
	type ArticleTag,
	type FeatureItem,
	type NoteType,
	type TextFormat,
} from '@domain/article/entities/article.entity';
import {
	ARTICLE_KINDS,
	ARTICLE_KIND_NUMBER_MAX,
	ARTICLE_KIND_NUMBER_MIN,
	type ArticleKind,
} from '@domain/shared/curriculum';

const ARTICLE_STATUSES: ArticleStatus[] = ['DRAFT', 'ARCHIVED', 'PUBLISHED'];
const ARTICLE_LEVELS: ArticleLevel[] = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'];
const ARTICLE_TAGS: ArticleTag[] = [
	'THEORY',
	'COMPONENT',
	'EXAMPLE',
	'ALGORITHM',
	'STRUCTURE',
	'ARCHITECTURE',
	'PATTERNS',
];
const NOTE_TYPES: NoteType[] = ['INFO', 'WARNING', 'ERROR'];
const TEXT_FORMATS: TextFormat[] = ['HTML', 'MARKDOWN'];

// --- Вложенные объекты данных ---

class TextBlockDataDto {
	[key: string]: unknown;
	@IsString() @IsNotEmpty() @MaxLength(50000) public content!: string;
	@IsIn(TEXT_FORMATS) public format!: TextFormat;
}

class NoteBlockDataDto {
	[key: string]: unknown;
	@IsString() @IsNotEmpty() @MaxLength(5000) public text!: string;
	@IsIn(NOTE_TYPES) public noteType!: NoteType;
}

class CodeBlockDataDto {
	[key: string]: unknown;
	@IsString() @IsNotEmpty() @MaxLength(50000) public code!: string;
	@IsString() @IsNotEmpty() @MaxLength(100) public language!: string;
	@IsString() @IsOptional() @MaxLength(255) public filename?: string;
}

class ImageBlockDataDto {
	[key: string]: unknown;
	@IsUrl() public url!: string;
	@IsString() @IsNotEmpty() @MaxLength(500) public alt!: string;
	@IsString() @IsOptional() @MaxLength(500) public caption?: string;
}

class ComplexityBlockDataDto {
	[key: string]: unknown;
	@IsString() @IsNotEmpty() @MaxLength(100) public time!: string;
	@IsString() @IsNotEmpty() @MaxLength(100) public space!: string;
	@IsString() @IsNotEmpty() @MaxLength(50000) public description!: string;
}

class FeatureItemDto implements FeatureItem {
	[key: string]: unknown;
	@IsString() @IsNotEmpty() @MaxLength(255) public title!: string;
	@IsString() @IsNotEmpty() @MaxLength(2000) public description!: string;
}

class FeaturesBlockDataDto {
	[key: string]: unknown;
	@IsString() @IsNotEmpty() @MaxLength(255) public sectionTitle!: string;
	@IsArray()
	@ValidateNested({ each: true })
	@Type(() => FeatureItemDto)
	public items!: FeatureItemDto[];
}

// --- Классы Блоков ---

class TextBlockDto {
	@IsIn(['TEXT']) public type = 'TEXT' as const;
	@ValidateNested() @Type(() => TextBlockDataDto) public data!: TextBlockDataDto;
}
class NoteBlockDto {
	@IsIn(['NOTE']) public type = 'NOTE' as const;
	@ValidateNested() @Type(() => NoteBlockDataDto) public data!: NoteBlockDataDto;
}
class CodeBlockDto {
	@IsIn(['CODE']) public type = 'CODE' as const;
	@ValidateNested() @Type(() => CodeBlockDataDto) public data!: CodeBlockDataDto;
}
class ImageBlockDto {
	@IsIn(['IMAGE']) public type = 'IMAGE' as const;
	@ValidateNested() @Type(() => ImageBlockDataDto) public data!: ImageBlockDataDto;
}
class ComplexityBlockDto {
	@IsIn(['COMPLEXITY']) public type = 'COMPLEXITY' as const;
	@ValidateNested() @Type(() => ComplexityBlockDataDto) public data!: ComplexityBlockDataDto;
}
class FeaturesBlockDto {
	@IsIn(['FEATURES']) public type = 'FEATURES' as const;
	@ValidateNested() @Type(() => FeaturesBlockDataDto) public data!: FeaturesBlockDataDto;
}

// --- Метаданные ---

class ArticleImageDto {
	@IsUrl() public url!: string;
	@IsString() @IsNotEmpty() @MaxLength(500) public alt!: string;
	@IsString() @IsOptional() @MaxLength(500) public caption?: string;
}

class SeoMetadataDto {
	@IsString() @IsOptional() @MaxLength(500) public description?: string;
	@IsArray()
	@ArrayMaxSize(20)
	@IsString({ each: true })
	@MaxLength(50, { each: true })
	public keywords: string[] = [];
}

// --- Главная DTO ---

export class CreateArticleDto {
	@IsString()
	@IsNotEmpty()
	@MaxLength(255)
	@Matches(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/, {
		message: 'slug: допустимы a-z, 0-9, дефис и подчёркивание',
	})
	public slug!: string;
	@IsString() @IsNotEmpty() @MaxLength(255) public title!: string;
	@IsString() @IsNotEmpty() @MaxLength(2000) public leadText!: string;
	@IsString() @IsNotEmpty() @MaxLength(50000) public description!: string;

	@IsString() @IsOptional() @MaxLength(100) public problemId?: string | null;
	@IsUUID() @IsNotEmpty() public categoryId!: string;

	@IsArray() @IsIn(ARTICLE_TAGS, { each: true }) public tags!: ArticleTag[];
	@IsIn(ARTICLE_STATUSES) public status!: ArticleStatus;
	@IsIn(ARTICLE_LEVELS) public level!: ArticleLevel;

	@ValidateNested()
	@Type(() => ArticleImageDto)
	@IsOptional()
	public coverImage?: ArticleImageDto | null;

	@IsInt() @Min(1) public readingTimeMinutes!: number;

	@ValidateNested() @Type(() => SeoMetadataDto) public seo!: SeoMetadataDto;

	@IsArray()
	@ArrayMaxSize(100)
	@ValidateNested({ each: true })
	@Type(() => Object, {
		keepDiscriminatorProperty: true,
		discriminator: {
			property: 'type',
			subTypes: [
				{ value: TextBlockDto, name: 'TEXT' },
				{ value: NoteBlockDto, name: 'NOTE' },
				{ value: CodeBlockDto, name: 'CODE' },
				{ value: ImageBlockDto, name: 'IMAGE' },
				{ value: ComplexityBlockDto, name: 'COMPLEXITY' },
				{ value: FeaturesBlockDto, name: 'FEATURES' },
			],
		},
	})
	public blocks!: (
		| TextBlockDto
		| NoteBlockDto
		| CodeBlockDto
		| ImageBlockDto
		| ComplexityBlockDto
		| FeaturesBlockDto
	)[];

	// --- Код статьи боковой панели (Гл-08): необязателен, задаётся парой ---
	// Пара проверяется в домене (resolveArticleCode): при PATCH поле может прийти одно,
	// и тогда оно накладывается на сохранённое значение второго. null — «убрать код».

	@IsIn([...ARTICLE_KINDS]) @IsOptional() public kind?: ArticleKind | null;

	@IsInt()
	@Min(ARTICLE_KIND_NUMBER_MIN)
	@Max(ARTICLE_KIND_NUMBER_MAX)
	@IsOptional()
	public kindNumber?: number | null;

	@IsIn([...ARTICLE_PRIORITIES]) @IsOptional() public priority?: ArticlePriority | null;
}
