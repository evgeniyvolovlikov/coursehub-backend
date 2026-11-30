import { ApiProperty } from '@nestjs/swagger';

import { Type } from 'class-transformer';
import {
	ArrayMaxSize,
	ArrayMinSize,
	IsArray,
	IsInt,
	IsUUID,
	Min,
	ValidateNested,
} from 'class-validator';

const MAX_MODULES = 100;

export class ModuleRangeDto {
	@ApiProperty({ format: 'uuid', description: 'Секция курса, которая становится модулем' })
	@IsUUID()
	public sectionId!: string;

	@ApiProperty({ minimum: 1, example: 23, description: 'Первый урок модуля, включительно' })
	@IsInt()
	@Min(1)
	public lessonFrom!: number;

	@ApiProperty({
		minimum: 1,
		example: 34,
		description: 'Последний урок модуля, включительно',
	})
	@IsInt()
	@Min(1)
	public lessonTo!: number;
}

export class ReplaceModuleRangesDto {
	@ApiProperty({
		type: [ModuleRangeDto],
		description:
			'Все модули курса. Секции, которых нет в списке, перестают быть модулями. ' +
			'Диапазоны идут встык с урока 1, без пересечений, порядок модулей (orderIndex) ' +
			'совпадает с порядком уроков, и каждый урок курса попадает ровно в один модуль',
	})
	@IsArray()
	@ArrayMinSize(1)
	@ArrayMaxSize(MAX_MODULES)
	@ValidateNested({ each: true })
	@Type(() => ModuleRangeDto)
	public modules!: ModuleRangeDto[];
}
