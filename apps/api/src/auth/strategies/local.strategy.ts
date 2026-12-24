import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { EMAIL_MAX_LENGTH, PASSWORD_MAX_LENGTH } from '@notion/shared';
import { Strategy } from 'passport-local';
import type { User } from '../../users/user.entity.js';
import { AuthService, INVALID_CREDENTIALS } from '../auth.service.js';

@Injectable()
export class LocalStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly auth: AuthService) {
    super({ usernameField: 'email', passwordField: 'password' });
  }

  async validate(email: unknown, password: unknown): Promise<User> {
    // Guards run before the ValidationPipe, so check types and cap sizes here before hashing.
    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      email.length > EMAIL_MAX_LENGTH ||
      password.length > PASSWORD_MAX_LENGTH
    ) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    const user = await this.auth.validateCredentials(email, password);
    if (!user) throw new UnauthorizedException(INVALID_CREDENTIALS);
    return user;
  }
}
