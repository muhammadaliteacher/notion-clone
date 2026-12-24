import { join } from 'node:path';
import { defineConfig } from 'vitest/config';

// The e2e tests run against a separate `<db>_test` database on the same server
// (created and migrated by test/global-setup.ts), never against the dev database.
try {
  process.loadEnvFile(join(import.meta.dirname, '.env'));
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}

function testDatabaseUrl(): string {
  if (process.env.E2E_DATABASE_URL) return process.env.E2E_DATABASE_URL;
  const base = process.env.DATABASE_URL;
  if (!base) throw new Error('DATABASE_URL is not set (apps/api/.env)');
  const url = new URL(base);
  url.pathname = `${url.pathname.replace(/^\//, '')}_test`;
  return url.toString();
}

process.env.E2E_DATABASE_URL = testDatabaseUrl();

export default defineConfig({
  test: {
    globals: true,
    include: ['test/**/*.e2e-spec.ts'],
    globalSetup: ['test/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: process.env.E2E_DATABASE_URL,
      THROTTLE_ENABLED: 'false',
      WEB_ORIGIN: 'http://localhost:3000',
    },
  },
});
