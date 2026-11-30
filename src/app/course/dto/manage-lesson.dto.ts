import { PartialType } from '@nestjs/mapped-types';
import { ApiPropertyOptional } from '@nestjs/swagger';

import { Type } from 'class-transformer';
import {
	IsBoolean,
	IsIn,
	IsInt,
	IsNotEmpty,
	IsOptional,
	IsString,
	IsUUID,
	IsUrl,
	MaxLength,
	Min,
	ValidateNested,
} from 'class-validator';

export type TextFormat = 'HTML' | 'MARKDOWN';

class LessonContentDataDto {
	@IsString() @IsNotEmpty() @MaxLength(50000) public content!: string;
	@IsIn(['HTML', 'MARKDOWN']) public format!: TextFormat;
}

class LessonTextBlockDto {
	@IsIn(['TEXT']) public type = 'TEXT' as const;
	@ValidateNested() @Type(() => LessonContentDataDto) public data!: LessonContentDataDto;
}

export class CreateLessonDto {
	/** Сквозной номер урока в курсе: уникален и определяет модуль урока */
	@IsInt() @Min(0) public sequenceOrder!: number;

	@IsString() @IsNotEmpty() @MaxLength(255) public title!: string;
	@IsString() @IsOptional() @MaxLength(5000) public description?: string;

	@ValidateNested()
	@Type(() => LessonTextBlockDto)
	@IsOptional()
	public block?: LessonTextBlockDto;

	@IsUrl() @IsOptional() public videoUrl?: string;
	@IsInt() @Min(0) @IsOptional() public durationSeconds?: number;
	@IsBoolean() @IsOptional() public isFree?: boolean;
	@IsBoolean() @IsOptional() public hasCodeEditor?: boolean;

	/**
	 * Устарело: модуль урока вычисляется по sequenceOrder. Поле оставлено ради старых
	 * клиентов: совпадающее значение и null игнорируются, другой модуль — 400.
	 * У курса без диапазонов модулей урок остаётся без модуля, пока диапазоны не заданы.
	 */
	@ApiPropertyOptional({
		format: 'uuid',
		nullable: true,
		deprecated: true,
		description:
			'Устарело: модуль урока определяется номером урока. Совпадающее значение и null ' +
			'игнорируются, sectionId другого модуля — 400. Будет удалено в следующей версии API',
	})
	@IsUUID()
	@IsOptional()
	public sectionId?: string;
}

export class UpdateLessonDto extends PartialType(CreateLessonDto) {}
