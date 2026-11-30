import { ApiProperty } from '@nestjs/swagger';

import { Equals, IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

import { NEWSLETTER_LOCALES } from '@domain/newsletter/entities/newsletter.entity';
import { NEWSLETTER_RULE } from '@domain/newsletter/utils/newsletter-policy';

/** Форму адреса проверяет домен (normalizeEmail); здесь — только грубые границы */
const RAW_EMAIL_MAX_LENGTH = 320;
const RAW_TOKEN_MAX_LENGTH = 64;

export class SubscribeDto {
	@ApiProperty({ example: 'student@mail.ru' })
	@IsString()
	@MaxLength(RAW_EMAIL_MAX_LENGTH)
	public email!: string;

	@ApiProperty({
		required: false,
		enum: NEWSLETTER_LOCALES,
		description: 'Язык служебных писем',
	})
	@IsOptional()
	@IsIn(NEWSLETTER_LOCALES)
	public locale?: string;

	@ApiProperty({
		description: 'Согласие на получение рассылки и обработку адреса — только true',
		example: true,
	})
	@IsBoolean()
	@Equals(true, { message: 'consent: нужно согласие на получение рассылки' })
	public consent!: boolean;
}

export class ConfirmSubscriptionDto {
	@ApiProperty({ description: 'Токен из ссылки в письме' })
	@IsString()
	@MaxLength(RAW_TOKEN_MAX_LENGTH)
	public token!: string;
}

export class UnsubscribeDto {
	@ApiProperty({ description: 'id подписчика из ссылки' })
	@IsString()
	@MaxLength(RAW_TOKEN_MAX_LENGTH)
	public id!: string;

	@ApiProperty({ description: 'Подпись ссылки' })
	@IsString()
	@MaxLength(RAW_TOKEN_MAX_LENGTH)
	public token!: string;
}

export class CampaignDraftDto {
	@ApiProperty({ example: 'Модуль 02: Signals открыт' })
	@IsString()
	@MaxLength(NEWSLETTER_RULE.SUBJECT_MAX_LENGTH + 50)
	public subject!: string;

	@ApiProperty({ description: 'Текст письма: абзацы через пустую строку, ссылки как есть' })
	@IsString()
	@MaxLength(NEWSLETTER_RULE.BODY_MAX_LENGTH + 500)
	public body!: string;
}
