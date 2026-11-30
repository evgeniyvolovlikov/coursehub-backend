import { IsInt, IsNotEmpty, IsOptional, IsString, IsUUID } from 'class-validator';

export class CreateCategoryDto {
	@IsString() @IsNotEmpty() public title!: string;
	@IsUUID() @IsNotEmpty() public sectionId!: string;
	@IsInt() @IsOptional() public orderIndex?: number;
}
