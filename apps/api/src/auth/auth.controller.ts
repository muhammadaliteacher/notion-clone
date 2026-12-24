import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import type { AuthResponse, PublicUser } from '@notion/shared';
import type { Request, Response } from 'express';
import type { EnvironmentVariables } from '../config/env.validation.js';
import type { User } from '../users/user.entity.js';
import { normalizeEmail } from '../users/user.entity.js';
import type { AuthUser } from './auth.constants.js';
import { AuthService, RefreshFailedException, type Session } from './auth.service.js';
import { CurrentUser } from './decorators/current-user.decorator.js';
import { Public } from './decorators/public.decorator.js';
import { RegisterDto } from './dto/register.dto.js';
import { LocalAuthGuard } from './guards/local-auth.guard.js';
import { OriginGuard } from './guards/origin.guard.js';
import { clearRefreshCookie, readRefreshCookie, setRefreshCookie } from './refresh-cookie.js';

const MINUTE_MS = 60_000;

/**
 * Per IP + email, so one IP cannot lock out other users' emails. LocalAuthGuard only accepts
 * credentials from the body, so this key matches the account that is actually tried.
 */
function loginTracker(req: Record<string, unknown>): string {
  const body = req.body as { email?: unknown } | undefined;
  const email = typeof body?.email === 'string' ? normalizeEmail(body.email) : '';
  return `${String(req.ip)}:${email}`;
}

@Controller('auth')
export class AuthController {
  private readonly secureCookie: boolean;

  constructor(
    private readonly auth: AuthService,
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.secureCookie = config.get('NODE_ENV', { infer: true }) === 'production';
  }

  @Public()
  @UseGuards(OriginGuard)
  @Throttle({ default: { limit: 5, ttl: MINUTE_MS } })
  @Post('register')
  @Header('Cache-Control', 'no-store')
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    return this.sendSession(res, await this.auth.register(dto));
  }

  @Public()
  @UseGuards(OriginGuard, LocalAuthGuard)
  @Throttle({
    // Per IP across all emails (stops password spraying from one IP).
    default: { limit: 20, ttl: MINUTE_MS },
    credentials: { limit: 5, ttl: MINUTE_MS, getTracker: loginTracker },
  })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async login(
    @CurrentUser() user: User,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    return this.sendSession(res, await this.auth.login(user));
  }

  @Public()
  @UseGuards(OriginGuard)
  @Throttle({ default: { limit: 30, ttl: MINUTE_MS } })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    try {
      return this.sendSession(res, await this.auth.refresh(readRefreshCookie(req)));
    } catch (error) {
      // On a race the jar already holds the newer cookie: clearing it would log the user out.
      if (error instanceof RefreshFailedException && error.code !== 'refresh_race') {
        clearRefreshCookie(res, this.secureCookie);
      }
      throw error;
    }
  }

  /** Public: the access token may already be expired. Always 204, even for unknown tokens. */
  @Public()
  @UseGuards(OriginGuard)
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(readRefreshCookie(req));
    clearRefreshCookie(res, this.secureCookie);
  }

  @Get('me')
  @Header('Cache-Control', 'no-store')
  me(@CurrentUser() user: AuthUser): Promise<PublicUser> {
    return this.auth.me(user.id);
  }

  private sendSession(res: Response, session: Session): AuthResponse {
    setRefreshCookie(res, session.refresh.token, session.refresh.expiresAt, this.secureCookie);
    return session.body;
  }
}
