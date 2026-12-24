# CLAUDE.md — Notion Clone (Notes MVP)

## Project
A Notion-like note-taking app. Current scope: notes only (pages, nested pages, block editor,
covers/icons, trash, search). No databases/kanban, no real-time collaboration yet.

## Communication
- Reply to me in Uzbek. Code, comments, commit messages and identifiers in English.
- Before large changes, show a short plan and wait for my approval.
- Work only on the current phase. Do not start the next phase on your own.

## Session start (always)
At the start of every session, before doing anything else:
1. Read the project docs: `CLAUDE.md`, `data/process.md`, and `README.md` if it exists.
2. Check `git status` and `git log --oneline -10`.
3. Tell me in Uzbek, in 3-5 lines: which phase is done, what is in progress, open problems,
   and what you will do now. Then continue with my request.

## Progress log: `data/process.md`
`data/process.md` is the project's memory between sessions. Keep it accurate.
- Create the `data/` folder and the file if they do not exist (use the template structure in it).
- At the end of every phase (or when I stop a session mid-phase), append an entry at the top of
  the "Log" section:
  ```
  ### <YYYY-MM-DD> — Phase <N>: <name> — <done | in progress>
  - Done: what was built (short bullets)
  - Files: main files/folders created or changed
  - Decisions: important choices and why (e.g. "presigned GET instead of public bucket")
  - Commands: new or changed commands
  - Open: known bugs, TODOs, what is left
  - Next: the next step
  ```
- Also update the "Current status" table at the top of the file.
- Write it in English, short and factual. Never put secrets, passwords or tokens in it.
- Subagents must read it too; when delegating, tell them to read `data/process.md`.

## Model routing (difficulty-based)
The main session is started with `claude --model opusplan`:
Opus is used in plan mode, Sonnet is used while implementing.
Besides that, route work by difficulty:

| Difficulty | Examples | Who does it |
|---|---|---|
| HIGH | architecture, DB schema, auth/token flow, tree/move logic, autosave races, security review | delegate design or review to the `architect` subagent (Opus), then implement in the main session |
| MEDIUM | normal features, UI components, endpoints, tests | main session (Sonnet) |
| LOW | renames, lint/type fixes, small text/style tweaks, boilerplate, README updates | delegate to the `quick-fixer` subagent (Haiku) |

Rules:
- At the start of each phase, in your plan, label every task HIGH / MEDIUM / LOW and say who will do it.
- Every phase prompt has a "Difficulty" line. For HIGH phases, after implementation ask
  `architect` to review `git diff` and fix what it finds.
- Give subagents a self-contained task: the files to look at, the goal and the expected output.
  They do not see this conversation.
- Do not delegate tiny things that are faster to do directly; delegation costs extra tokens.

## Tech stack (do not change without asking)
- Monorepo: Turborepo + pnpm workspaces
- `apps/web`: Next.js (App Router) + TypeScript + Tailwind CSS + shadcn/ui
  - Data fetching: TanStack Query; small client state: Zustand
  - Editor: BlockNote
  - Drag & drop in sidebar: dnd-kit
- `apps/api`: NestJS + TypeScript
  - ORM: TypeORM (migrations only, `synchronize: false`). Do NOT add Drizzle.
  - Auth: Passport + JWT (access token in memory, refresh token in httpOnly cookie), argon2 for hashing
  - Validation: class-validator + class-transformer, global ValidationPipe (whitelist: true)
  - Config: @nestjs/config with env validation
  - Files: MinIO (S3-compatible) via @aws-sdk/client-s3, presigned URLs
- `packages/shared`: shared TypeScript types / DTO shapes used by web and api
- Database: PostgreSQL
- Docker: docker-compose for postgres + minio in development

## Folder structure
```
apps/
  web/            # Next.js
  api/            # NestJS
packages/
  shared/         # shared types
docker-compose.yml
.env.example
```

## Conventions
- Strict TypeScript, no `any` unless justified in a comment.
- NestJS: one module per feature (`auth`, `users`, `pages`, `files`), controller -> service -> repository.
- Every endpoint that touches a page must check that the page belongs to the current user.
- API prefix: `/api`. Errors use standard NestJS HTTP exceptions.
- Frontend: server components by default, `"use client"` only where needed.
- Keep components small; put API calls in `apps/web/lib/api/*`.

## Commands (keep this section updated)
pnpm 10 via corepack: `corepack enable pnpm`. Env files: copy `apps/api/.env.example` -> `apps/api/.env`,
`apps/web/.env.example` -> `apps/web/.env.local` (root `.env` is optional, only overrides compose defaults).
- `pnpm install`
- `docker compose up -d` — start postgres (localhost:5434) + minio (API :9000, console :9001); `minio-init` creates the bucket and exits
- `docker compose ps` / `docker compose logs -f <service>` / `docker compose down` (`down -v` also deletes data)
- `pnpm dev` — run web (http://localhost:3000) + api (http://localhost:4000/api) + shared in watch mode
- `pnpm build` — build all
- `pnpm lint`, `pnpm typecheck`, `pnpm test` — all workspaces via turbo
- `pnpm format` / `pnpm format:check` — Prettier
- `pnpm --filter api test` / `pnpm --filter api test:watch` — API unit tests (Vitest)
- `pnpm --filter api test:e2e` — API e2e tests (builds first; needs `docker compose up -d`; uses a separate `<db>_test` database, override with `E2E_DATABASE_URL`)
- `pnpm --filter <web|api|@notion/shared> <script>` — run one workspace's script
- `curl http://localhost:4000/api/health` — returns `{"status":"ok"}`
- `apps/api/pages.http` — Pages API request examples (VS Code REST Client / JetBrains HTTP client)
- Migrations (each builds first, CLI runs on `dist/database/data-source.js`): `pnpm --filter api migration:generate src/migrations/<Name>` (then `pnpm format`), `migration:run`, `migration:revert`, `migration:show`, `migration:create src/migrations/<Name>` (empty)

Notes: NestJS 12 is ESM-only — relative imports in `apps/api` need `.js` extensions.
`packages/shared` is consumed from its `dist/`; turbo builds it before dev/lint/typecheck/test.

## Definition of done (for every phase)
1. `pnpm lint` and `pnpm typecheck` pass.
2. Tests for new backend logic pass.
3. The feature was checked manually or with a test, and you tell me how to check it.
4. `data/process.md` is updated (log entry + "Current status" table).
5. Give me a short summary in Uzbek + a suggested commit message. Do not commit unless I ask.
