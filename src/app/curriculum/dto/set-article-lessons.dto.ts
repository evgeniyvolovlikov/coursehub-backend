import { ApiProperty } from '@nestjs/swagger';

import { ArrayMaxSize, IsArray, IsUUID } from 'class-validator';

// Самая «широкая» статья плана привязана к 3 урокам; запас — на будущие курсы
const MAX_LESSONS_PER_ARTICLE = 50;

export class SetArticleLessonsDto {
	@ApiProperty({
		type: [String],
		format: 'uuid',
		description:
			'Полный список уроков статьи (замена). Модули статьи вычисляются по номерам уроков. ' +
			'Пустой список допустим только для статьи без кода.',
		example: ['8f0c7c1e-2f6a-4a51-9a0e-4b3f9a6f1c28'],
	})
	@IsArray()
	@ArrayMaxSize(MAX_LESSONS_PER_ARTICLE)
	@IsUUID('all', { each: true })
	public lessonIds!: string[];
}
