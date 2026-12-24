import { join } from 'node:path';
import type { DataSourceOptions } from 'typeorm';
import { RefreshToken } from '../auth/refresh-token.entity.js';
import { Page } from '../pages/page.entity.js';
import { User } from '../users/user.entity.js';

export type PostgresOptions = Extract<DataSourceOptions, { type: 'postgres' }>;

/** Shared by the Nest app and the TypeORM CLI data source. */
export function buildDataSourceOptions(url: string): PostgresOptions {
  return {
    type: 'postgres',
    url,
    // Explicit list instead of globs: globs break between src (ts) and dist (js) under ESM.
    entities: [User, RefreshToken, Page],
    migrations: [join(import.meta.dirname, '..', 'migrations', '*.js')],
    synchronize: false,
    // gen_random_uuid() is built into PostgreSQL 13+, so no extension has to be installed.
    uuidExtension: 'pgcrypto',
    installExtensions: false,
  };
}
