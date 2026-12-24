import type { PublicUser } from './user.js';

export interface RegisterRequest {
  email: string;
  password: string;
  name: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

/** Body of register, login and refresh. The refresh token travels only in an httpOnly cookie. */
export interface AuthResponse {
  accessToken: string;
  user: PublicUser;
}

/**
 * `code` on 401 responses from POST /auth/refresh.
 * `refresh_race`: the token was rotated a moment ago by a concurrent request; retry once.
 */
export type RefreshErrorCode = 'refresh_invalid' | 'refresh_race';

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const NAME_MAX_LENGTH = 100;
export const EMAIL_MAX_LENGTH = 320;
