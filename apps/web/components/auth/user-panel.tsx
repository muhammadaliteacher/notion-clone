'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { logout } from '@/lib/api/auth';
import { useAuthStore } from '@/lib/auth/store';

/** Placeholder home content: the AuthGate guarantees a user here. */
export function UserPanel() {
  const user = useAuthStore((s) => s.user);
  const [pending, setPending] = useState(false);

  const onLogout = async () => {
    setPending(true);
    // The AuthGate redirects to /login once the session is cleared, even if the request failed.
    await logout().catch(() => undefined);
  };

  return (
    <div className="flex flex-col items-center gap-4">
      <p className="text-lg">
        Signed in as <span className="font-medium">{user?.name}</span>
      </p>
      <p className="text-muted-foreground text-sm">{user?.email}</p>
      <Button variant="outline" onClick={onLogout} disabled={pending}>
        {pending ? 'Logging out…' : 'Log out'}
      </Button>
    </div>
  );
}
