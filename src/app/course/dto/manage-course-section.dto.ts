import { PartialType } from '@nestjs/mapped-types';

import { IsInt, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class CreateCourseSectionDto {
	@IsString() @IsNotEmpty() @MaxLength(255) public title!: string;
	@IsString()
	@IsNotEmpty()
	@MaxLength(255)
	@Matches(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/, {
		message: 'slug: допустимы a-z, 0-9, дефис и подчёркивание',
	})
	public slug!: string;
	@IsInt() @IsOptional() public orderIndex?: number;
}

export class UpdateCourseSectionDto extends PartialType(CreateCourseSectionDto) {}
