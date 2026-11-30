import { ExecutionContext, createParamDecorator } from '@nestjs/common';

import type { JwtPayload } from '../strategies/jwt.strategy';

export const CurrentUser = createParamDecorator(
	(_: unknown, ctx: ExecutionContext): JwtPayload | undefined => {
		const request = ctx.switchToHttp().getRequest<{ user?: JwtPayload }>();
		return request.user;
	},
);
