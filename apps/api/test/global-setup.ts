import { join } from 'node:path';
import pg from 'pg';
import { DataSource } from 'typeorm';

/** Creates the test database if needed and applies the built migrations (run `nest build` first). */
export default async function setup(): Promise<void> {
  const testUrl = process.env.E2E_DATABASE_URL;
  if (!testUrl) throw new Error('E2E_DATABASE_URL is not set');
  const dbName = new URL(testUrl).pathname.slice(1);
  if (!/^[a-z0-9_]+_test$/.test(dbName)) throw new Error('Refusing to use a non-test database');

  const adminUrl = new URL(testUrl);
  adminUrl.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  try {
    const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (exists.rowCount === 0) await admin.query(`CREATE DATABASE "${dbName}"`);
  } finally {
    await admin.end();
  }

  const dataSource = new DataSource({
    type: 'postgres',
    url: testUrl,
    migrations: [join(import.meta.dirname, '..', 'dist', 'migrations', '*.js')],
  });
  await dataSource.initialize();
  try {
    await dataSource.runMigrations({ transaction: 'each' });
  } finally {
    await dataSource.destroy();
  }
}
