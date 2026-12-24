import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

/**
 * The authenticated principal set by Passport: `AuthUser` behind JwtAuthGuard,
 * the `User` entity behind LocalAuthGuard. Annotate the parameter with the right type.
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): unknown => ctx.switchToHttp().getRequest<Request>().user,
);
