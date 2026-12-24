import type { AuthResponse, LoginRequest, PublicUser, RegisterRequest } from '@notion/shared';
import { apiFetch, setSession, waitForPendingRefresh } from './client';

const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('auth');

// Another tab logged out: drop our in-memory session too.
channel?.addEventListener('message', (event: MessageEvent) => {
  if (event.data === 'logout') setSession(null);
});

export async function register(data: RegisterRequest): Promise<AuthResponse> {
  const session = await apiFetch<AuthResponse>('/auth/register', { method: 'POST', json: data });
  setSession(session);
  return session;
}

export async function login(data: LoginRequest): Promise<AuthResponse> {
  const session = await apiFetch<AuthResponse>('/auth/login', { method: 'POST', json: data });
  setSession(session);
  return session;
}

export async function logout(): Promise<void> {
  try {
    // Let an in-flight refresh finish first, so logout sends (and revokes) the newest cookie.
    await waitForPendingRefresh();
    await apiFetch<void>('/auth/logout', { method: 'POST' });
  } finally {
    setSession(null);
    channel?.postMessage('logout');
  }
}

export function fetchMe(): Promise<PublicUser> {
  return apiFetch<PublicUser>('/auth/me');
}
