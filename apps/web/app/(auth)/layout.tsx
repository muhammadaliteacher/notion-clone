import type { ReactNode } from 'react';
import { GuestGate } from '@/components/auth/auth-gate';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <GuestGate>
      <main className="flex flex-1 items-center justify-center p-6">{children}</main>
    </GuestGate>
  );
}
