# Project progress — Notion Clone (Notes MVP)

Read this file together with CLAUDE.md at the start of every session.
Newest log entries go on top.

## Current status

| Phase | Name | Status | Notes |
|---|---|---|---|
| 0 | Monorepo + Docker | done | Turborepo/pnpm, Next 16, NestJS 12 (ESM), postgres + minio, /api/health |
| 1 | Database (TypeORM) | done | users, refresh_tokens, pages; Init migration; CLI runs on dist |
| 2 | Authentication | done | JWT access (memory) + rotating refresh cookie with reuse detection; /login, /register, AuthGate |
| 3 | Pages API | done | 10 REST endpoints, recursive CTEs, per-owner advisory lock, batch archive/restore, search_text; architect review: no HIGH, 2 MEDIUM fixed |
| 4 | Layout + Sidebar | not started | |
| 5 | BlockNote editor + autosave | not started | |
| 6 | Files (MinIO): cover, icon, images | not started | |
| 7 | Trash + search | not started | |
| 8 | Polish, tests, deploy | not started | |

## Open problems / TODO
- Postgres runs on host port 5434 (5432/5433 taken on the dev machine); change POSTGRES_PORT + DATABASE_URL together.
- MinIO image is the community build `pgsty/minio` (upstream stopped publishing images); re-check before deploy.
- Always call `normalizeEmail()` in services/DTOs; the column transformer does not run in QueryBuilder/raw SQL.
- Auth: an access JWT stays valid up to 15m after logout/reuse revocation (`sid` is not checked per request) — accepted; revisit for sensitive routes.
- Auth: `trust proxy` is set whenever NODE_ENV=production; make it a `TRUST_PROXY` env setting before deploy (otherwise X-Forwarded-For spoofing bypasses rate limits).
- Auth: throttler storage is in memory (per process); use a shared store if the API runs on several instances.
- Web has no test runner yet; `safeNextPath` was checked with a one-off script only (add Vitest for web in Phase 8).
- Production must keep web and API on the same site (e.g. app.x.com + api.x.com): the refresh cookie is SameSite=Strict and host-only.
- Throttler: global 100/min per IP may be hit by autosave PATCH + sidebar traffic — debounce autosave and revisit limits in Phase 5.
- Pages: deleting a page also deletes trash roots below it (children archived earlier), via FK cascade — show a "N pages will be deleted" count in Phase 7.
- Pages: trash is capped at 200 rows without pagination; search is ILIKE without an index (full scan of the owner's pages) — add `pg_trgm` GIN indexes / pagination in Phase 7.
- Pages: deleted pages will leave orphan MinIO objects (Phase 6).
- Later: refresh_tokens grows with every refresh (rotated rows kept for reuse detection) — add a cleanup job + index `refresh_tokens.expires_at`; consider partial trash index `(owner_id, archived_at) WHERE is_archived` in Phase 7.
- `cover_url`/`icon`: bucket is private — decide in Phase 6 whether to store object keys instead of URLs.

## Key decisions
- ORM: TypeORM only, no Drizzle.
- Auth: NestJS Passport + JWT, refresh token in httpOnly cookie.
- Editor: BlockNote. Files: MinIO (S3-compatible).
- Monorepo: Turborepo + pnpm.
- Versions: NestJS 12 (ESM, Vitest), Next.js 16 (App Router, cacheComponents), TypeScript 6.0 (7.x not yet supported by typescript-eslint / Next ESLint), ESLint 10, Tailwind 4, shadcn/ui (base-nova).
- DB: TypeORM 1.x, explicit snake_case names for every column/index/constraint; integer dense `position`; archive is a soft flag, FK cascades are for hard delete only.
- Env is validated on API startup with @nestjs/config + class-validator; errors list names only, never values.
- Pages tree: adjacency list + recursive CTEs (owner_id in every step, `CYCLE` guard), not TypeORM `@Tree`; structural ops take a per-owner advisory lock.

## Log

### 2026-12-24 — Phase 3: Pages API — done
- Done: `PagesModule` with `GET /pages/tree|trash|search`, `GET/PATCH/DELETE /pages/:id`, `POST /pages`, `PATCH /pages/:id/move`, `POST /pages/:id/archive|restore`; shared request/response types and limits; migration `AddPageSearchText`; global JSON body guard; unit tests (helpers, validator, PagesService) and e2e tests (all flows, two-user isolation, concurrency). Architect designed the tree/move/archive logic and reviewed the diff (no HIGH; MEDIUM deep-nesting 500 and NUL/surrogate 500 fixed; LOW empty-PATCH-on-archived and archive timestamp fixed).
- Files: apps/api/src/pages/** (controller, service, repository, module, page-tree, positions, plain-text, like-escape, dto/, validators/, specs), apps/api/src/common/{json-body-guard,is-storable-text}.ts(+spec), apps/api/src/migrations/1798109454931-AddPageSearchText.ts, apps/api/src/{app.module,app.setup}.ts, apps/api/src/pages/page.entity.ts, apps/api/test/pages.e2e-spec.ts, apps/api/pages.http, packages/shared/src/page.ts.
- Decisions:
  - Recursive CTE over the adjacency list instead of TypeORM tree (closure/mpath needs its own schema, ignores the composite owner FK, no archive filter or ordering). Every CTE step filters `owner_id`; `CYCLE` clause guards loops.
  - All SQL lives in `PagesRepository` as raw SQL (TypeORM update builders would bump `updated_at` on renumbering). UPDATE/DELETE ... RETURNING is wrapped in `WITH ... SELECT` (TypeORM returns `[rows, count]` for UPDATE/DELETE).
  - One `pg_advisory_xact_lock(hashtextextended('pages:'||owner))` for create/move/archive/restore/delete: a move touches two sibling groups, and crossing moves A->B / B->A could both pass a per-group cycle check. PATCH is a single `UPDATE ... WHERE is_archived = false` outside the lock (404 vs 409 decided by a follow-up select).
  - Invariant: a live page has a live parent (or is a root). Create/move into an archived parent = 409; moving an archived page = 409; cycle or self = 400; foreign or missing ids = 404 everywhere.
  - Move `position` = final index in the target sibling list (dnd-kit `arrayMove`), clamped to [0, n]; only changed positions are written; the old group is renumbered densely.
  - Archive = one batch with a single `archived_at` (`clock_timestamp()` read once, after the lock). Restore brings back only that batch (compared in SQL, no JS Date precision loss), goes back under a live parent or to the root, always last. Trash lists only trash roots.
  - Delete only archived pages (409 otherwise); descendants go by FK cascade.
  - Search: `search_text` column (select: false) filled by `extractPlainText` on PATCH; ILIKE on title + search_text with `%`/`_`/`\` escaped; live pages only; title matches first; limit 20.
  - `content`: array of `{type: string}` blocks, ≤ 10k top-level blocks and ≤ 1 MB JSON → 400; JSON body limit 2 MB → 413 above it.
  - Global `jsonBodyGuard` after the JSON parser: depth ≤ 100 (class-transformer recursion would overflow → 500) and no NUL / lone surrogates in strings or keys (Postgres rejects them in text/jsonb). Query `q` uses `@IsStorableText`.
  - `updated_at` is bumped only by PATCH; an empty PATCH returns the page unchanged (409 if archived). `coverUrl` is http(s) only until Phase 6.
- Commands: `apps/api/pages.http` (VS Code REST Client / JetBrains HTTP client examples); `pnpm --filter api migration:run` applies `AddPageSearchText`.
- Open: see "Open problems / TODO" (throttler vs autosave, delete cascades through earlier trash roots, trash cap/search index, orphan MinIO objects).
- Next: Phase 4 — Layout + Sidebar.

### 2026-12-24 — Phase 2: Authentication — done
- Done: UsersModule (create with 409 on `uq_users_email`, lookups by normalized email); AuthModule with Passport local + jwt; `POST /auth/register|login|refresh|logout`, `GET /auth/me`; global `JwtAuthGuard` + `@Public()`, `@CurrentUser()`; `OriginGuard`; throttler; argon2id; migration `RefreshTokenFamily`; web `/login`, `/register` (react-hook-form + zod + shadcn Field), API client with in-memory access token and refresh-once retry, Zustand auth store, `AuthGate`/`GuestGate`, placeholder home with name + logout. Architect designed the flow and reviewed the diff (no HIGH; all 5 MEDIUM fixed).
- Files: apps/api/src/auth/** (controller, service, token.service, password.service, refresh-cookie, constants, guards/, strategies/, decorators/, dto/), apps/api/src/users/users.{module,service}.ts, apps/api/src/{app.module,app.setup,main}.ts, apps/api/src/config/{duration,env.validation}.ts, apps/api/src/migrations/1798108686603-RefreshTokenFamily.ts, apps/api/test/*, apps/api/vitest.e2e.config.ts, packages/shared/src/auth.ts, apps/web/lib/api/{client,auth}.ts, apps/web/lib/auth/*, apps/web/components/auth/*, apps/web/app/(app)/*, apps/web/app/(auth)/*.
- Decisions:
  - Refresh token = 32 random bytes; DB stores HMAC-SHA256 keyed with JWT_REFRESH_SECRET (a DB leak alone cannot match cookies; changing the secret logs everyone out).
  - `refresh_tokens.family_id` = session id; rotation on every refresh with sliding 7d expiry; `replaced_by_id`, `revoked_reason` (rotated|logout|reuse), `race_seen_at`.
  - Rotation/reuse/logout take `pg_advisory_xact_lock(hashtextextended(family_id))` first, then the row lock (`FOR UPDATE`): no lost revocations, fixed lock order.
  - Rotated <10s ago = race: 401 `refresh_race`, no token, session kept, `race_seen_at` set; a 2nd race presentation or a replay after 10s = reuse → whole family revoked (committed before the 401), cookie cleared. Only that family, not other devices.
  - Cookie `refresh_token`: httpOnly, SameSite=Strict, Path=/api/auth, Secure in production, host-only; `Cache-Control: no-store` on auth routes.
  - Access JWT HS256 15m: `sub`, `sid`, `iss=notion-api`, `aud=notion-web`; strategy pins alg/iss/aud, no DB hit; `/me` loads the user.
  - CSRF: SameSite=Strict + `OriginGuard` (Origin must equal WEB_ORIGIN, missing = 403) on register/login/refresh/logout. Logout is public and always 204.
  - argon2id m=19MiB t=2 p=1; dummy verify for unknown emails (same 401 message); login accepts string credentials from the body only (passport-local would read the query string).
  - Throttler: `default` 100/min per IP + `credentials` throttler; login 20/min per IP and 5/min per IP+email, register 5/min, refresh 30/min. `THROTTLE_ENABLED=false` only for e2e.
  - Env: TTLs must match `^\d+[smhd]$`; access and refresh secrets must differ.
  - Route protection is client-side (`AuthGate` restores the session via refresh on load), because the in-memory token and the API-host cookie are invisible to Next proxy. Single-flight refresh + `navigator.locks` across tabs; `BroadcastChannel('auth')` propagates logout; logout waits for an in-flight refresh. `next` param is parsed and must stay same-origin.
  - E2E tests use a separate `<db>_test` database created/migrated by the global setup; refuse to truncate any DB whose name does not end with `_test`.
- Commands: `pnpm --filter api test:e2e` (needs `docker compose up -d`; override DB with `E2E_DATABASE_URL`).
- Open: see "Open problems / TODO" (15m access-token window, TRUST_PROXY, in-memory throttler, web tests, refresh_tokens cleanup). TanStack Query not added yet (no server data on the web side so far).
- Next: Phase 3 — Pages API.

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
