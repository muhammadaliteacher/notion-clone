# Project progress — Notion Clone (Notes MVP)

Read this file together with CLAUDE.md at the start of every session.
Newest log entries go on top.

## Current status

| Phase | Name | Status | Notes |
|---|---|---|---|
| 0 | Monorepo + Docker | done | Turborepo/pnpm, Next 16, NestJS 12 (ESM), postgres + minio, /api/health |
| 1 | Database (TypeORM) | done | users, refresh_tokens, pages; Init migration; CLI runs on dist |
| 2 | Authentication | not started | |
| 3 | Pages API | not started | |
| 4 | Layout + Sidebar | not started | |
| 5 | BlockNote editor + autosave | not started | |
| 6 | Files (MinIO): cover, icon, images | not started | |
| 7 | Trash + search | not started | |
| 8 | Polish, tests, deploy | not started | |

## Open problems / TODO
- Postgres runs on host port 5434 (5432/5433 taken on the dev machine); change POSTGRES_PORT + DATABASE_URL together.
- MinIO image is the community build `pgsty/minio` (upstream stopped publishing images); re-check before deploy.
- Phase 2: always call `normalizeEmail()` in services/DTOs; the column transformer does not run in QueryBuilder/raw SQL.
- Phase 2: refresh-token rotation with reuse detection needs `family_id` (or `replaced_by_id`) — add in the Phase 2 migration.
- Phase 3: serialize sibling changes per owner (advisory xact lock or FOR UPDATE), detect move cycles with a recursive CTE, set `updated_at` manually in raw SQL; sidebar queries must not select `content`.
- Later: index `refresh_tokens.expires_at` when a cleanup job exists; consider partial trash index `(owner_id, archived_at) WHERE is_archived` in Phase 7.
- `cover_url`/`icon`: bucket is private — decide in Phase 6 whether to store object keys instead of URLs.

## Key decisions
- ORM: TypeORM only, no Drizzle.
- Auth: NestJS Passport + JWT, refresh token in httpOnly cookie.
- Editor: BlockNote. Files: MinIO (S3-compatible).
- Monorepo: Turborepo + pnpm.
- Versions: NestJS 12 (ESM, Vitest), Next.js 16 (App Router, cacheComponents), TypeScript 6.0 (7.x not yet supported by typescript-eslint / Next ESLint), ESLint 10, Tailwind 4, shadcn/ui (base-nova).
- DB: TypeORM 1.x, explicit snake_case names for every column/index/constraint; integer dense `position`; archive is a soft flag, FK cascades are for hard delete only.
- Env is validated on API startup with @nestjs/config + class-validator; errors list names only, never values.

## Log

### 2026-12-24 — Phase 1: Database (TypeORM) — done
- Done: typeorm 1.1.4 + @nestjs/typeorm 12 + pg; `DatabaseModule` (forRootAsync with ConfigService, synchronize false); CLI data source; entities `User`, `RefreshToken`, `Page`; initial migration (run/revert/re-run verified on a fresh DB, `--check` shows no drift); shared types `PublicUser`, `PageSummary`, `Page`, `PageContent`; unit test for `normalizeEmail`.
- Files: apps/api/src/database/{typeorm.options.ts,data-source.ts,database.module.ts}, apps/api/src/users/user.entity.ts(+spec), apps/api/src/auth/refresh-token.entity.ts, apps/api/src/pages/page.entity.ts, apps/api/src/migrations/1798107595126-Init.ts, apps/api/src/app.module.ts, apps/api/package.json, packages/shared/src/{user.ts,page.ts,index.ts}.
- Decisions:
  - TypeORM CLI runs against built `dist` (only tsc emits decorator metadata; prod runs dist) — no ts-node/tsx.
  - Entities listed explicitly (no globs); migrations glob `dist/migrations/*.js`.
  - `gen_random_uuid()` via `uuidExtension: 'pgcrypto'`, `installExtensions: false` (built into PG13+).
  - Email: lowercase in app + `chk_users_email_lower` + plain unique (not citext / functional index, which generate cannot diff).
  - `position` integer, dense per sibling group, no unique index (renumbering would violate it).
  - Composite FK `(parent_id, owner_id) -> pages(id, owner_id)` so a parent always has the same owner (architect review); `uq_pages_id_owner` backs it.
  - Checks: parent != self, `is_archived = (archived_at IS NOT NULL)`, position >= 0.
  - Indexes: `idx_pages_owner_parent_position` (ordered children, NULL parent = root), `idx_pages_owner_archived` (trash / live pages), `idx_pages_parent` (cascade + subtree queries), `uq_refresh_tokens_token_hash` (lookup by SHA-256), `idx_refresh_tokens_user` (revoke all, cascade).
  - `data-source.ts` loads `apps/api/.env` relative to its own file, not the cwd.
- Commands: `pnpm --filter api migration:generate src/migrations/<Name>`, `migration:run`, `migration:revert`, `migration:show`, `migration:create`, `typeorm` (all build first).
- Open: see "Open problems / TODO" (email normalization in services, refresh-token family, Phase 3 locking/cycles).
- Next: Phase 2 — Authentication.

### 2026-12-24 — Phase 0: Monorepo + Docker — done
- Done: Turborepo + pnpm workspaces; apps/web (Next.js 16, Tailwind 4, ESLint, shadcn/ui); apps/api (NestJS 12 ESM, /api prefix, CORS for WEB_ORIGIN, global ValidationPipe, env validation, GET /api/health); packages/shared (`HealthResponse`, ESM, built to dist); docker-compose (postgres 18.7, minio + one-shot `minio-init` creating a private bucket); root configs (turbo, tsconfig base, Prettier, editorconfig, gitignore); README + .env.example files; Vitest tests for health and env validation.
- Files: package.json, pnpm-workspace.yaml, turbo.json, tsconfig.base.json, .prettierrc, .editorconfig, .gitignore, docker-compose.yml, .env.example, apps/api/src/{main.ts,app.module.ts,config/,health/}, apps/web/{app/,components/,lib/api/}, packages/shared/src/, README.md, CLAUDE.md (Commands).
- Decisions: NestJS 12 (latest, ESM-only) with Vitest as in the official template; TypeScript ~6.0 because typescript-eslint and eslint-config-next do not support 7.x yet; Postgres on host port 5434 and all ports bound to 127.0.0.1; `pgsty/minio` image because upstream MinIO images were removed from Docker Hub; bucket is private (files will use presigned URLs); shared package consumed from dist so both Next and Nest read plain JS.
- Commands: see CLAUDE.md "Commands" (`pnpm dev/lint/typecheck/test/format`, `docker compose up -d`).
- Open: home page is a placeholder showing API status; Next generated apps/web/AGENTS.md automatically; peer-dependency warnings from eslint-config-next plugins on ESLint 10 (harmless, same as create-next-app default).
- Git: repo on GitHub (`origin` = github.com/muhammadaliteacher/notion-clone, branch `main`); Phase 0 is the first commit `7f7000c` (the initial `init` commit was amended with a proper message and force-pushed); git author is set per repo (`git config --local`).
- Next: Phase 1 — TypeORM + PostgreSQL connection, ESM-compatible migrations setup.

<!-- New entries go here, newest first. Format:
### YYYY-MM-DD — Phase N: name — done | in progress
- Done:
- Files:
- Decisions:
- Commands:
- Open:
- Next:
-->
