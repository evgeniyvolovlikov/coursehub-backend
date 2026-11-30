import { ApiProperty } from '@nestjs/swagger';

import { IsString, MaxLength } from 'class-validator';

/**
 * Длина — с запасом к пределу домена (2000 после нормализации): пробелы и \r\n по краям
 * отрезаются уже в validateCommentBody, а здесь только отсекается откровенный мусор.
 */
const RAW_BODY_MAX_LENGTH = 4000;

export class CommentBodyDto {
	@ApiProperty({
		description: 'Текст комментария: простой текст, 1–2000 символов после обрезки пробелов',
		example: 'А чем linkedSignal отличается от computed с effect?',
		maxLength: 2000,
	})
	@IsString()
	@MaxLength(RAW_BODY_MAX_LENGTH)
	public body!: string;
}
