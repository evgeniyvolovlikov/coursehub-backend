import { UnauthenticatedDomainError } from '@domain/shared/domain-exception';

export type InvalidRefreshTokenReason =
	'missing' | 'unknown' | 'expired' | 'concurrent' | 'reused' | 'user_deleted';

const MESSAGES: Record<InvalidRefreshTokenReason, string> = {
	missing: 'Refresh token missing',
	unknown: 'Invalid or revoked refresh token',
	expired: 'Refresh token expired',
	concurrent: 'Refresh token was just used, retry with the new one',
	reused: 'Refresh token reuse detected',
	user_deleted: 'User no longer exists',
};

// Один класс с причиной вместо UnauthorizedException из @nestjs/common внутри domain
export class InvalidRefreshTokenException extends UnauthenticatedDomainError {
	public constructor(public readonly reason: InvalidRefreshTokenReason) {
		super(MESSAGES[reason]);
	}
}
