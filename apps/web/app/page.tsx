import { Suspense } from 'react';
import { ApiStatus } from '@/components/api-status';
import { Button } from '@/components/ui/button';

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-8">
      <h1 className="text-3xl font-semibold tracking-tight">Notion Clone</h1>
      <p className="text-muted-foreground text-sm">
        API status:{' '}
        <Suspense fallback={<span>checking…</span>}>
          <ApiStatus />
        </Suspense>
      </p>
      <Button disabled>Coming soon</Button>
    </main>
  );
}
