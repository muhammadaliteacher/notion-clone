import { Injectable, UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Request } from 'express';
import { INVALID_CREDENTIALS } from '../auth.service.js';

@Injectable()
export class LocalAuthGuard extends AuthGuard('local') {
  /**
   * passport-local falls back to the query string; accept string credentials from the body only
   * (keeps passwords out of URLs and logs, and keeps the login throttle key honest).
   */
  override canActivate(context: ExecutionContext) {
    const body = context.switchToHttp().getRequest<Request>().body as
      Record<string, unknown> | undefined;
    if (typeof body?.email !== 'string' || typeof body.password !== 'string') {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    return super.canActivate(context);
  }
}
