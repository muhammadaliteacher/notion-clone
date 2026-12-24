import {
  ForbiddenException,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { EnvironmentVariables } from '../../config/env.validation.js';

/**
 * CSRF defense in depth for the cookie-based auth routes (on top of SameSite=Strict):
 * the Origin header must be the web app's origin. A missing Origin is rejected too.
 */
@Injectable()
export class OriginGuard implements CanActivate {
  private readonly allowedOrigin: string;

  constructor(config: ConfigService<EnvironmentVariables, true>) {
    this.allowedOrigin = new URL(config.get('WEB_ORIGIN', { infer: true })).origin;
  }

  canActivate(context: ExecutionContext): boolean {
    const origin = context.switchToHttp().getRequest<Request>().headers.origin;
    if (origin !== this.allowedOrigin) throw new ForbiddenException('Origin not allowed');
    return true;
  }
}
