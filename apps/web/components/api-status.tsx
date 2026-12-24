import { connection } from 'next/server';
import { getHealth } from '@/lib/api/health';

export async function ApiStatus() {
  await connection();
  const health = await getHealth();

  return (
    <span className={health ? 'text-green-600' : 'text-destructive'}>
      {health?.status ?? 'unreachable'}
    </span>
  );
}
