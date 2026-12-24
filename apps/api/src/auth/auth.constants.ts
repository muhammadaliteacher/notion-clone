export const REFRESH_COOKIE_NAME = 'refresh_token';
/** The cookie is only sent to the auth routes (global prefix `api`). */
export const REFRESH_COOKIE_PATH = '/api/auth';

export const JWT_ISSUER = 'notion-api';
export const JWT_AUDIENCE = 'notion-web';

/**
 * A token rotated less than this long ago is treated as a concurrent-refresh race
 * (no token issued, session kept). Older replays count as reuse and end the session.
 */
export const REFRESH_REUSE_GRACE_MS = 10_000;

/** Payload of the access JWT (plus iat, exp, iss, aud). */
export interface AccessTokenPayload {
  sub: string;
  /** Session id = refresh token family id. */
  sid: string;
}

/** What the JWT strategy puts on `request.user`. */
export interface AuthUser {
  id: string;
  sessionId: string;
}
