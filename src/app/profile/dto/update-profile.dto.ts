import { ApiPropertyOptional } from '@nestjs/swagger';

import { IsNotIn, IsOptional, IsString, IsUrl, Matches, MaxLength } from 'class-validator';

// Совпадает с форматом автогенерируемых имён (base_hex8): только a-z, 0-9, "_"
export const USERNAME_PATTERN = /^[a-z0-9_]{3,30}$/;
// "me" коллидирует с маршрутом GET /profile/me: такой профиль был бы недоступен публично
const RESERVED_USERNAMES = ['me', 'admin', 'api', 'root', 'support', 'settings'];
const MAX_URL_LENGTH = 2048;

export class UpdateProfileDto {
	@ApiPropertyOptional({ example: 'evgeny_dev', pattern: USERNAME_PATTERN.source })
	@IsOptional()
	@IsString()
	@Matches(USERNAME_PATTERN, { message: 'username: 3–30 символов a-z, 0-9, "_"' })
	@IsNotIn(RESERVED_USERNAMES, { message: 'username: это имя зарезервировано' })
	public username?: string;

	@ApiPropertyOptional({ example: 'Evgeny', maxLength: 50 })
	@IsOptional()
	@IsString()
	@MaxLength(50)
	public firstName?: string;

	@ApiPropertyOptional({ example: 'Smith', maxLength: 50 })
	@IsOptional()
	@IsString()
	@MaxLength(50)
	public lastName?: string;

	// Только аватары Яндекса по https: аватар виден в отзывах всем, и ссылка на чужой сервер
	// стала бы трекинг-пикселем, раскрывающим IP зрителей (включая админа)
	@ApiPropertyOptional({
		example: 'https://avatars.yandex.net/get-yapic/0/islands-200',
	})
	@IsOptional()
	@IsUrl({
		protocols: ['https'],
		require_protocol: true,
		host_whitelist: ['avatars.yandex.net'],
	})
	@MaxLength(MAX_URL_LENGTH)
	public avatarUrl?: string;

	@ApiPropertyOptional({ example: 'Full-stack developer', maxLength: 500 })
	@IsOptional()
	@IsString()
	@MaxLength(500)
	public bio?: string;
}
