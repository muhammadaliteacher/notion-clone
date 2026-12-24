import type { PublicUser } from '@notion/shared';
import { create } from 'zustand';
import { onSessionChange } from '@/lib/api/client';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

interface AuthState {
  status: AuthStatus;
  user: PublicUser | null;
}

/** `loading` until the first refresh attempt after a page load has finished. */
export const useAuthStore = create<AuthState>(() => ({ status: 'loading', user: null }));

onSessionChange((session) => {
  useAuthStore.setState(
    session
      ? { status: 'authenticated', user: session.user }
      : { status: 'unauthenticated', user: null },
  );
});
