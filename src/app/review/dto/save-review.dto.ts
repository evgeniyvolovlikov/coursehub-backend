import { ApiProperty } from '@nestjs/swagger';

import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

/** Запас к пределу домена (2000 после нормализации): здесь только отсекается мусор */
const RAW_BODY_MAX_LENGTH = 4000;

export class SaveReviewDto {
	@ApiProperty({ description: 'Оценка курса', minimum: 1, maximum: 5, example: 5 })
	@IsInt()
	@Min(1)
	@Max(5)
	public rating!: number;

	@ApiProperty({
		required: false,
		description: 'Текст отзыва, до 2000 символов. Пусто — отзыв только оценкой',
		example: 'Наконец-то понял сигналы и linkedSignal',
		maxLength: 2000,
	})
	@IsOptional()
	@IsString()
	@MaxLength(RAW_BODY_MAX_LENGTH)
	public body?: string;
}
