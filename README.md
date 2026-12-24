# Notion Clone

A Notion-like note-taking app. Current scope: notes MVP (pages, nested pages, block editor, covers/icons, trash, search). No databases or real-time collaboration yet.

## Tech stack

- Monorepo: Turborepo + pnpm workspaces
- Web: Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui, TanStack Query, Zustand, BlockNote, dnd-kit
- API: NestJS, TypeScript, TypeORM (migrations only), Passport + JWT, argon2, class-validator
- Files: MinIO (S3-compatible) with presigned URLs
- Database: PostgreSQL
- Docker Compose for PostgreSQL and MinIO in development

## Project structure

```
apps/
  web/            # Next.js frontend
  api/            # NestJS backend
packages/
  shared/         # shared TypeScript types
docker-compose.yml
data/process.md   # project progress log
```

## Prerequisites

- Node.js >= 22
- pnpm 10: `corepack enable pnpm`
- Docker Desktop (with `docker compose`)

## Setup

```bash
pnpm install
cp .env.example .env                       # optional: override compose defaults
cp apps/api/.env.example apps/api/.env     # then replace both JWT secrets
cp apps/web/.env.example apps/web/.env.local
docker compose up -d                       # postgres + minio + minio-init (creates the private bucket)
pnpm dev
```

Generate the JWT secrets with `openssl rand -hex 32` and set `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` to different values in `apps/api/.env`.

## URLs and ports

| Service | URL / address | Notes |
|---|---|---|
| Web | http://localhost:3000 | Next.js app |
| API | http://localhost:4000/api | All routes use the `/api` prefix |
| API health | http://localhost:4000/api/health | Returns `{"status":"ok"}` |
| PostgreSQL | localhost:5434 | 5434 because 5432 and 5433 are often taken |
| MinIO API | http://localhost:9000 | S3-compatible endpoint |
| MinIO console | http://localhost:9001 | Login with `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` |

## Commands

| Command | Description |
|---|---|
| `pnpm dev` | Run web and API in development mode |
| `pnpm build` | Build all apps |
| `pnpm lint` | Lint all packages |
| `pnpm typecheck` | Type-check all packages |
| `pnpm test` | Run all tests |
| `pnpm --filter api test` | Run API tests only |
| `pnpm format` | Format files with Prettier |
| `pnpm format:check` | Check formatting without changing files |
| `docker compose ps` | Show container status |
| `docker compose logs -f` | Follow container logs |
| `docker compose down` | Stop containers, keep data |
| `docker compose down -v` | **Stops containers and deletes all database and file data (volumes).** |

## Notes

- The API refuses to start if its environment is invalid. Variables are validated with `@nestjs/config` and class-validator.
- The MinIO image is `pgsty/minio` because upstream MinIO stopped publishing Docker images.
- NestJS 12 is ESM-only, so relative imports in `apps/api` use `.js` extensions.
- `packages/shared` must be built. Turbo does this automatically before `dev`, `lint`, `typecheck` and `test`.

## Progress

See [data/process.md](data/process.md) for the current phase status and the progress log.
