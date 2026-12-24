// Entry point for the TypeORM CLI only (run against dist, see package.json scripts).
// Not imported by the app or by tests: it reads .env as a side effect.
import 'reflect-metadata';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from './typeorm.options.js';

try {
  // Resolved from this file (dist/database), not from the cwd.
  process.loadEnvFile(join(import.meta.dirname, '..', '..', '.env'));
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set (apps/api/.env)');

export default new DataSource(buildDataSourceOptions(url));
