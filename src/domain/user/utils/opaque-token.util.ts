import { createHash, randomBytes } from 'node:crypto';

const TOKEN_BYTES = 32; // 256 бит энтропии

export function generateOpaqueToken(): string {
	return randomBytes(TOKEN_BYTES).toString('base64url');
}

// В БД хранится только SHA-256: утечка дампа не даёт рабочих refresh-токенов.
// Соль не нужна — токен случайный и высокоэнтропийный, перебор невозможен.
export function hashOpaqueToken(token: string): string {
	return createHash('sha256').update(token).digest('hex');
}
