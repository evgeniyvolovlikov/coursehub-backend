import { ApiProperty } from '@nestjs/swagger';

import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

import {
	SUPPORT_CATEGORIES,
	SUPPORT_LOCALES,
	SUPPORT_STATUSES,
} from '@domain/support/entities/support.entity';
import { SUPPORT_RULE } from '@domain/support/utils/support-policy';

/**
 * Точные границы (после trim) проверяет домен — validateTicket; здесь грубые, чтобы
 * не гонять мегабайты через нормализацию. Запас — на пробелы по краям.
 */
const SLACK = 200;

export class CreateSupportTicketDto {
	@ApiProperty({ enum: SUPPORT_CATEGORIES, example: 'BUG' })
	@IsIn(SUPPORT_CATEGORIES)
	public category!: string;

	@ApiProperty({ example: 'Не воспроизводится видео урока 28' })
	@IsString()
	@MaxLength(SUPPORT_RULE.SUBJECT_MAX_LENGTH + SLACK)
	public subject!: string;

	@ApiProperty({ example: 'В Safari 18 видео не стартует, в Chrome всё работает.' })
	@IsString()
	@MaxLength(SUPPORT_RULE.BODY_MAX_LENGTH + SLACK)
	public body!: string;

	@ApiProperty({
		required: false,
		enum: SUPPORT_LOCALES,
		description: 'Язык интерфейса: на нём придёт письмо с ответом',
	})
	@IsOptional()
	@IsIn(SUPPORT_LOCALES)
	public locale?: string;
}

export class ReplySupportTicketDto {
	@ApiProperty({ example: 'Спасибо! Исправили, обновите страницу.' })
	@IsString()
	@MaxLength(SUPPORT_RULE.REPLY_MAX_LENGTH + SLACK)
	public reply!: string;
}

export class ListSupportTicketsQueryDto {
	@ApiProperty({ required: false, enum: SUPPORT_STATUSES, description: 'Нет — все' })
	@IsOptional()
	@IsIn(SUPPORT_STATUSES)
	public status?: string;
}
