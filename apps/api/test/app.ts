import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';

export const ORIGIN = 'http://localhost:3000';

export async function createTestApp(): Promise<{ app: NestExpressApplication; db: DataSource }> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: ['error'] });
  configureApp(app);
  await app.init();
  const db = app.get(DataSource);
  const [{ name }] = (await db.query('SELECT current_database() AS name')) as [{ name: string }];
  if (!name.endsWith('_test')) throw new Error(`Refusing to truncate non-test database ${name}`);
  await db.query('TRUNCATE users, refresh_tokens, pages CASCADE');
  return { app, db };
}

/** Value of the refresh_token cookie in a response, or undefined; '' when it was cleared. */
export function refreshCookie(res: { headers: Record<string, unknown> }): string | undefined {
  const header = res.headers['set-cookie'];
  const cookies = Array.isArray(header) ? (header as string[]) : [];
  const cookie = cookies.find((c) => c.startsWith('refresh_token='));
  return cookie?.split(';')[0]?.slice('refresh_token='.length);
}
