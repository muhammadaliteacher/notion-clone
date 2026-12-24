import { randomUUID } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { AuthResponse, PublicUser, RefreshErrorCode } from '@notion/shared';
import type { User } from '../users/user.entity.js';
import { toPublicUser, UsersService } from '../users/users.service.js';
import type { RegisterDto } from './dto/register.dto.js';
import { PasswordService } from './password.service.js';
import { TokenService, type IssuedRefreshToken } from './token.service.js';

export interface Session {
  body: AuthResponse;
  refresh: IssuedRefreshToken;
}

/** 401 from POST /auth/refresh; `code` tells the client whether a retry makes sense. */
export class RefreshFailedException extends UnauthorizedException {
  constructor(readonly code: RefreshErrorCode) {
    super({ statusCode: 401, error: 'Unauthorized', message: 'Session expired', code });
  }
}

export const INVALID_CREDENTIALS = 'Invalid email or password';

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
  ) {}

  async register(dto: RegisterDto): Promise<Session> {
    const passwordHash = await this.passwords.hash(dto.password);
    const user = await this.users.create({ email: dto.email, name: dto.name, passwordHash });
    return this.startSession(user);
  }

  /** Returns null for both an unknown email and a wrong password, after the same amount of work. */
  async validateCredentials(email: string, password: string): Promise<User | null> {
    const user = await this.users.findByEmail(email);
    if (!user) {
      await this.passwords.verifyDummy(password);
      return null;
    }
    return (await this.passwords.verify(user.passwordHash, password)) ? user : null;
  }

  login(user: User): Promise<Session> {
    return this.startSession(user);
  }

  async refresh(token: string | undefined): Promise<Session> {
    if (!token) throw new RefreshFailedException('refresh_invalid');
    const result = await this.tokens.rotate(token);
    if (result.kind === 'race') throw new RefreshFailedException('refresh_race');
    if (result.kind !== 'rotated') throw new RefreshFailedException('refresh_invalid');

    const user = await this.users.findById(result.userId);
    if (!user) throw new RefreshFailedException('refresh_invalid');
    const accessToken = await this.tokens.signAccessToken(user.id, result.familyId);
    return { body: { accessToken, user: toPublicUser(user) }, refresh: result.refresh };
  }

  async logout(token: string | undefined): Promise<void> {
    if (token) await this.tokens.revokeSession(token);
  }

  async me(userId: string): Promise<PublicUser> {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException();
    return toPublicUser(user);
  }

  private async startSession(user: User): Promise<Session> {
    const familyId = randomUUID();
    const refresh = await this.tokens.issue(user.id, familyId);
    const accessToken = await this.tokens.signAccessToken(user.id, familyId);
    return {
      body: { accessToken, user: toPublicUser(user) },
      refresh: { token: refresh.token, expiresAt: refresh.expiresAt },
    };
  }
}
