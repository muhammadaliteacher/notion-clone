'use client';

import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { refreshSession } from '@/lib/api/client';
import { nextPathFromLocation } from '@/lib/auth/next-path';
import { useAuthStore } from '@/lib/auth/store';

function FullPageLoader() {
  return (
    <div className="flex flex-1 items-center justify-center p-8" aria-busy="true">
      <span className="text-muted-foreground text-sm">Loading…</span>
    </div>
  );
}

/** After a page load the access token is gone: restore it from the refresh cookie once. */
function useRestoreSession() {
  const status = useAuthStore((s) => s.status);
  useEffect(() => {
    if (status === 'loading') void refreshSession();
  }, [status]);
  return status;
}

/** Wraps app routes: renders children only for a signed-in user, otherwise goes to /login. */
export function AuthGate({ children }: { children: ReactNode }) {
  const status = useRestoreSession();
  const router = useRouter();

  useEffect(() => {
    if (status !== 'unauthenticated') return;
    const here = `${window.location.pathname}${window.location.search}`;
    router.replace(here === '/' ? '/login' : `/login?next=${encodeURIComponent(here)}`);
  }, [status, router]);

  return status === 'authenticated' ? children : <FullPageLoader />;
}

/** Wraps /login and /register: a signed-in user is sent on to the app. */
export function GuestGate({ children }: { children: ReactNode }) {
  const status = useRestoreSession();
  const router = useRouter();

  useEffect(() => {
    if (status === 'authenticated') router.replace(nextPathFromLocation());
  }, [status, router]);

  return status === 'unauthenticated' ? children : <FullPageLoader />;
}
