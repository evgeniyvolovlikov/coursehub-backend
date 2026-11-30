import { IsInt, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateSectionDto {
	@IsString() @IsNotEmpty() public title!: string;
	@IsInt() @IsOptional() public orderIndex?: number;
}
