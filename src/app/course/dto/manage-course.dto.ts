import { PartialType } from '@nestjs/mapped-types';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import {
	IsBoolean,
	IsInt,
	IsNotEmpty,
	IsOptional,
	IsString,
	Matches,
	Max,
	MaxLength,
	Min,
	ValidateIf,
} from 'class-validator';

import { MAX_COURSE_PRICE_MINOR } from '@domain/course/utils/course-price';

export class CreateCourseDto {
	@ApiProperty({ example: 'angular-signals', description: 'Unique course slug' })
	@IsString()
	@IsNotEmpty()
	@MaxLength(255)
	@Matches(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/, {
		message: 'slug: допустимы a-z, 0-9, дефис и подчёркивание',
	})
	public slug!: string;

	@ApiProperty({ example: 'Angular Signals Deep Dive', description: 'Course title' })
	@IsString()
	@IsNotEmpty()
	@MaxLength(255)
	public title!: string;

	@ApiProperty({
		example: 'Complete guide to Angular Signals...',
		description: 'Course description',
	})
	@IsString()
	@IsNotEmpty()
	@MaxLength(5000)
	public description!: string;

	@ApiPropertyOptional({
		minimum: 0,
		maximum: MAX_COURSE_PRICE_MINOR,
		example: 199_000,
		description: 'Price in RUB kopecks; zero means no charge',
	})
	@ValidateIf((_object: unknown, value: unknown) => value !== undefined)
	@IsInt()
	@Min(0)
	@Max(MAX_COURSE_PRICE_MINOR)
	public priceMinor?: number;

	@ApiPropertyOptional({ default: false, description: 'Is course published' })
	@IsBoolean()
	@IsOptional()
	public isPublished?: boolean;
}

export class UpdateCourseDto extends PartialType(CreateCourseDto) {}
