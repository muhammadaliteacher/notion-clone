# Project progress — Notion Clone (Notes MVP)

Read this file together with CLAUDE.md at the start of every session.
Newest log entries go on top.

## Current status

| Phase | Name | Status | Notes |
|---|---|---|---|
| 0 | Monorepo + Docker | done | Turborepo/pnpm, Next 16, NestJS 12 (ESM), postgres + minio, /api/health |
| 1 | Database (TypeORM) | not started | |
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
- NestJS 12 is ESM-only: TypeORM CLI/migrations must be set up for ESM in Phase 1.

## Key decisions
- ORM: TypeORM only, no Drizzle.
- Auth: NestJS Passport + JWT, refresh token in httpOnly cookie.
- Editor: BlockNote. Files: MinIO (S3-compatible).
- Monorepo: Turborepo + pnpm.
- Versions: NestJS 12 (ESM, Vitest), Next.js 16 (App Router, cacheComponents), TypeScript 6.0 (7.x not yet supported by typescript-eslint / Next ESLint), ESLint 10, Tailwind 4, shadcn/ui (base-nova).
- Env is validated on API startup with @nestjs/config + class-validator; errors list names only, never values.

## Log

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
