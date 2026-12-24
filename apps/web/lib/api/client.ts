import type { AuthResponse } from '@notion/shared';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

/** Error for any non-2xx API response. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

// The access token lives only in memory (never localStorage); the refresh token is an httpOnly cookie.
let accessToken: string | null = null;

type SessionListener = (session: AuthResponse | null) => void;
const listeners = new Set<SessionListener>();

export function onSessionChange(listener: SessionListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setSession(session: AuthResponse | null): void {
  accessToken = session?.accessToken ?? null;
  for (const listener of listeners) listener(session);
}

// Auth routes that must never trigger a refresh-and-retry on 401.
const NO_REFRESH_PATHS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
]);

interface ApiOptions extends Omit<RequestInit, 'body'> {
  json?: unknown;
}

function send(path: string, { json, headers, ...init }: ApiOptions): Promise<Response> {
  const finalHeaders = new Headers(headers);
  if (json !== undefined) finalHeaders.set('Content-Type', 'application/json');
  if (accessToken) finalHeaders.set('Authorization', `Bearer ${accessToken}`);
  return fetch(`${API_URL}${path}`, {
    ...init,
    headers: finalHeaders,
    body: json === undefined ? undefined : JSON.stringify(json),
    credentials: 'include',
    cache: 'no-store',
  });
}

async function toApiError(res: Response): Promise<ApiError> {
  const body = (await res.json().catch(() => null)) as {
    message?: string | string[];
    code?: string;
  } | null;
  const message = Array.isArray(body?.message) ? body.message.join(', ') : body?.message;
  return new ApiError(res.status, message ?? res.statusText, body?.code);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function requestRefresh(): Promise<AuthResponse | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await send('/auth/refresh', { method: 'POST' });
    if (res.ok) return (await res.json()) as AuthResponse;
    const error = await toApiError(res);
    // Another tab rotated the token a moment ago; the cookie jar already holds the new one.
    if (error.code === 'refresh_race' && attempt === 0) {
      await sleep(200);
      continue;
    }
    return null;
  }
  return null;
}

/** Serializes refreshes across tabs so they do not present the same cookie concurrently. */
function withRefreshLock<T>(fn: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return navigator.locks.request('auth-refresh', fn);
  }
  return fn();
}

let refreshPromise: Promise<AuthResponse | null> | null = null;

/**
 * Exchanges the refresh cookie for a new access token. Single-flight: concurrent callers
 * (parallel 401s, React StrictMode double effects) share one request.
 */
export function refreshSession(): Promise<AuthResponse | null> {
  refreshPromise ??= withRefreshLock(() => requestRefresh().catch(() => null))
    .then((session) => {
      setSession(session);
      return session;
    })
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
}

/** Resolves once any in-flight refresh has settled. */
export async function waitForPendingRefresh(): Promise<void> {
  await refreshPromise;
}

/** JSON request to the API. On 401 it refreshes the session once and retries. */
export async function apiFetch<T>(path: string, options: ApiOptions = {}): Promise<T> {
  let res = await send(path, options);
  if (res.status === 401 && !NO_REFRESH_PATHS.has(path)) {
    const session = await refreshSession();
    if (session) res = await send(path, options);
  }
  if (!res.ok) throw await toApiError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
