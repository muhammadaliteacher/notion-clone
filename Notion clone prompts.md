# Notion klon — Claude Code uchun bosqichma-bosqich promptlar

## Qanday ishlatish kerak

1. Bo'sh papka yarating va unga `CLAUDE.md` faylini, `data/process.md` faylini hamda
   `.claude/agents/` papkasini (`architect.md`, `quick-fixer.md`) qo'ying.
   `data/process.md` loyihaning "xotirasi": Claude har bir bosqich oxirida unga nima qilinganini,
   qarorlarni va qolgan ishlarni yozadi, keyingi sessiya esa shu faylni o'qishdan boshlanadi.
2. Claude Code'ni shunday ishga tushiring: `claude --model opusplan`.
   Bu rejimda reja (plan mode, `Shift+Tab`) Opus'da, kod yozish esa Sonnet'da bajariladi.
   Qiyin dizayn va review ishlarini Claude `architect` subagentiga (Opus), mayda ishlarni esa
   `quick-fixer` subagentiga (Haiku) beradi. Bu qoidalar CLAUDE.md'da yozilgan.
3. Har bir bosqich uchun **yangi sessiya** oching (yoki oldingisidan keyin `/clear` qiling).
   CLAUDE.md har safar avtomatik o'qiladi, shuning uchun kontekst yo'qolmaydi.
4. Promptni **plan mode'da** yuboring. Claude reja tuzadi va har bir vazifani HIGH / MEDIUM / LOW
   deb belgilaydi. Rejani tasdiqlasangiz, u plan mode'dan chiqib ishni boshlaydi.
5. Bosqich tugagach, o'zingiz tekshiring va `git commit` qiling. Keyin keyingi bosqichga o'ting.
6. Sessiya uzayib ketsa, `/compact` qiling. Xato chiqsa, xato matnini to'liq bering.

Har bir prompt oxirida "Acceptance criteria" bor. Shu bandlar bajarilmaguncha keyingi bosqichga o'tmang.

### Bosqichlar va modellar

| Bosqich | Qiyinlik | Opus (architect) | Sonnet (asosiy sessiya) | Haiku (quick-fixer) |
|---|---|---|---|---|
| 0. Sozlash, Docker | MEDIUM | reja | sozlash | README, .env.example |
| 1. Ma'lumotlar bazasi | HIGH | sxema dizayni + review | entity, migration | — |
| 2. Auth | HIGH | token oqimi + xavfsizlik review | kod va testlar | forma matnlari |
| 3. Pages API | HIGH | daraxt/move dizayni + review | endpoint va testlar | — |
| 4. Sidebar | MEDIUM | — | UI, dnd-kit | stil tuzatishlari |
| 5. Muharrir | HIGH | avtosaqlash race'lari + review | BlockNote integratsiyasi | — |
| 6. Fayllar | MEDIUM | qisqa xavfsizlik review | presign, cover, ikonka | — |
| 7. Trash, qidiruv | LOW–MEDIUM | — | dialoglar | shortcut va matnlar |
| 8. Sayqallash | HIGH (review) | butun loyiha review | tuzatishlar, Dockerfile | README, mayda tuzatishlar |

Agar Claude subagentni o'zi chaqirmasa, unga to'g'ridan-to'g'ri ayting:
`Use the architect subagent to review this phase.`

---

## 0-bosqich. Monorepo va Docker

```
Start by reading the project docs: CLAUDE.md, data/process.md and README.md (if it exists).
Check git status, then tell me in Uzbek in 3-5 lines where the project stands.
We are doing PHASE 0: project setup. Do not build any features yet.
Difficulty: MEDIUM. Implement in the main session. Delegate README and .env.example
writing to the quick-fixer subagent once the setup works.

Tasks:
1. Initialize a Turborepo + pnpm workspaces monorepo with:
   - apps/web: Next.js (App Router, TypeScript, Tailwind CSS, ESLint), then init shadcn/ui
   - apps/api: NestJS (TypeScript), global prefix /api, CORS enabled for the web origin
   - packages/shared: TypeScript package for shared types, consumed by both apps
2. Root configs: turbo.json (dev, build, lint, typecheck, test pipelines), shared tsconfig base,
   Prettier, .gitignore, .editorconfig.
3. docker-compose.yml with:
   - postgres (with named volume, healthcheck)
   - minio (API + console ports, named volume) and a one-shot service that creates the bucket
4. .env.example for root/api/web with all variables (DB, JWT secrets, MinIO, URLs).
   apps/api must validate env on startup with @nestjs/config.
5. A GET /api/health endpoint in the api.
6. Create data/process.md from the template in CLAUDE.md if it does not exist.
7. Root README with setup steps. Fill in the "Commands" section of CLAUDE.md with real commands.

First show me the plan and the final folder tree, wait for my OK, then implement.

Acceptance criteria:
- data/process.md has a log entry for this phase and the status table is updated
- `docker compose up -d` starts postgres and minio, bucket exists
- `pnpm dev` runs both apps; web opens on its port, GET /api/health returns { status: "ok" }
- `pnpm lint` and `pnpm typecheck` pass
```

---

## 1-bosqich. Ma'lumotlar bazasi (TypeORM)

```
Start by reading the project docs: CLAUDE.md, data/process.md and README.md (if it exists).
Check git status, then tell me in Uzbek in 3-5 lines where the project stands.
PHASE 1: database layer with TypeORM in apps/api. No auth logic, no UI yet.
Difficulty: HIGH. First ask the architect subagent to design the entities, relations and indexes
below, then implement in the main session. After the migration runs, ask architect to review git diff.

Tasks:
1. Configure TypeORM with PostgreSQL via TypeOrmModule.forRootAsync using env config.
   synchronize: false. Create a separate data-source file for the TypeORM CLI and
   add migration scripts (generate, run, revert) to apps/api/package.json.
2. Entities:
   - User: id (uuid), email (unique, lowercase), passwordHash, name, avatarUrl (nullable),
     createdAt, updatedAt
   - RefreshToken: id, userId (FK, cascade delete), tokenHash, expiresAt, revokedAt (nullable), createdAt
   - Page: id (uuid), ownerId (FK User), parentId (nullable self FK, cascade delete),
     title (default ''), icon (nullable, emoji string), coverUrl (nullable),
     content (jsonb, nullable — BlockNote document), position (numeric or integer for ordering
     among siblings), isArchived (boolean, default false), archivedAt (nullable),
     createdAt, updatedAt
   - Indexes: Page(ownerId, parentId, position), Page(ownerId, isArchived)
3. Generate the initial migration and run it.
4. Put shared types for User (public fields) and Page in packages/shared.

Explain briefly why each index exists. Show the plan first.

Acceptance criteria:
- data/process.md has a log entry for this phase and the status table is updated
- Migration runs on a clean database and can be reverted
- Tables and indexes exist in postgres
- lint + typecheck pass
```

---

## 2-bosqich. Autentifikatsiya (backend + frontend)

```
Start by reading the project docs: CLAUDE.md, data/process.md and README.md (if it exists).
Check git status, then tell me in Uzbek in 3-5 lines where the project stands.
PHASE 2: authentication.
Difficulty: HIGH. Ask the architect subagent to design the token flow (access, refresh rotation,
reuse detection, cookie flags) before coding. Implement in the main session. At the end, ask architect
for a security review of git diff and fix every HIGH finding. Form texts/labels can go to quick-fixer.

Backend (apps/api):
1. UsersModule + AuthModule with Passport (local + jwt strategies).
2. Endpoints:
   - POST /api/auth/register { email, password, name }
   - POST /api/auth/login { email, password }
   - POST /api/auth/refresh  (reads refresh token from httpOnly cookie, rotates it)
   - POST /api/auth/logout   (revokes refresh token, clears cookie)
   - GET  /api/auth/me
3. Access token: short-lived JWT returned in the response body.
   Refresh token: random value, stored hashed in RefreshToken table, sent as httpOnly,
   secure (in production), sameSite cookie. Rotate on every refresh, detect reuse.
4. Passwords hashed with argon2. Validate DTOs (email format, password min 8 chars).
5. Global JwtAuthGuard with a @Public() decorator for open routes. @CurrentUser() decorator.
6. Rate-limit login/register with @nestjs/throttler.
7. Unit tests for AuthService, e2e test for register -> login -> me -> refresh -> logout.

Frontend (apps/web):
1. /login and /register pages with shadcn/ui forms (react-hook-form + zod).
2. API client in lib/api that keeps the access token in memory, sends credentials,
   and on 401 calls /auth/refresh once and retries.
3. Protect app routes: unauthenticated users are redirected to /login.
4. A minimal logged-in placeholder page showing the user's name and a logout button.

Show the plan first, including the token flow as a short diagram in text.

Acceptance criteria:
- data/process.md has a log entry for this phase and the status table is updated
- I can register, log in, reload the page and stay logged in, and log out
- Wrong password returns 401, duplicate email returns 409
- Tests pass, lint + typecheck pass
```

---

## 3-bosqich. Pages API

```
Start by reading the project docs: CLAUDE.md, data/process.md and README.md (if it exists).
Check git status, then tell me in Uzbek in 3-5 lines where the project stands.
PHASE 3: Pages REST API in apps/api. No UI in this phase.
Difficulty: HIGH. Ask the architect subagent to design the tree query, move (with cycle check and
position handling) and archive/restore cascade first. Implement in the main session, then ask architect
to review git diff, focusing on ownership checks and edge cases.

Endpoints (all require auth, all scoped to the current user):
- GET    /api/pages/tree               -> non-archived pages as a nested tree (id, title, icon, parentId, position, children)
- GET    /api/pages/:id                -> full page incl. content and breadcrumbs (ancestor ids/titles)
- POST   /api/pages                    -> { parentId?, title? } creates page at the end of siblings
- PATCH  /api/pages/:id                -> { title?, icon?, coverUrl?, content? }
- PATCH  /api/pages/:id/move           -> { parentId: string | null, position: number }
                                          must prevent moving a page into itself or its descendants
- POST   /api/pages/:id/archive        -> archives the page and all descendants
- POST   /api/pages/:id/restore        -> restores page (and descendants); if parent is archived, move to root
- GET    /api/pages/trash              -> archived pages
- DELETE /api/pages/:id                -> permanent delete, only allowed if archived
- GET    /api/pages/search?q=          -> search by title (ILIKE) and plain text of content, limit 20

Requirements:
- Use recursive CTE (or TypeORM tree queries) for descendants; explain your choice.
- Return 404 (not 403) when a page belongs to another user.
- DTO validation on every input. content is validated as an array (BlockNote blocks), max size limit.
- Unit tests for PagesService (move cycle check, archive/restore cascade, ownership).
- e2e tests for the main flows.
- Put request/response types in packages/shared.

Show the plan first.

Acceptance criteria:
- data/process.md has a log entry for this phase and the status table is updated
- All endpoints work (give me curl or .http examples to try them)
- Another user cannot read or change my pages
- Tests, lint, typecheck pass
```

---

## 4-bosqich. Layout va Sidebar

```
Start by reading the project docs: CLAUDE.md, data/process.md and README.md (if it exists).
Check git status, then tell me in Uzbek in 3-5 lines where the project stands.
PHASE 4: app layout and sidebar in apps/web. The editor comes in the next phase.
Difficulty: MEDIUM. Implement in the main session. No architect needed unless drag & drop nesting
gets complicated. Delegate style tweaks and lint fixes to quick-fixer.

Tasks:
1. App layout: resizable/collapsible left sidebar + main area, Notion-like minimal style,
   light and dark theme (next-themes).
2. Sidebar:
   - user menu (name, logout) at the top
   - "Search", "Trash" and "New page" buttons (search/trash can be placeholders for now)
   - page tree from GET /api/pages/tree with expand/collapse, icon + title
   - hover actions on each item: "+" (create child page), "..." menu (rename, delete -> archive)
   - drag & drop reordering and nesting with dnd-kit, calling PATCH /move
   - active page highlighted, expanded state remembered in Zustand (persist to localStorage)
3. Routes: /pages/[id] shows the page title and breadcrumbs (editor placeholder).
   Creating a page navigates to it.
4. TanStack Query: query keys for tree and page, optimistic updates for rename/create/move/archive.
5. Loading skeletons and error toasts (sonner).

Show the plan and the component list first.

Acceptance criteria:
- data/process.md has a log entry for this phase and the status table is updated
- Create, nest, rename, reorder and archive pages from the sidebar; state survives reload
- No layout jumps, works in dark mode
- lint + typecheck pass
```

---

## 5-bosqich. BlockNote muharriri va avtosaqlash

```
Start by reading the project docs: CLAUDE.md, data/process.md and README.md (if it exists).
Check git status, then tell me in Uzbek in 3-5 lines where the project stands.
PHASE 5: the page editor using BlockNote in apps/web.
Difficulty: HIGH. Ask the architect subagent to design the autosave logic (debounce, ordering of
requests, saving on navigation, no stale overwrites) before coding. Implement in the main session,
then ask architect to review git diff for data-loss risks.

Tasks:
1. On /pages/[id]:
   - big editable title at the top (updates sidebar title live, saved with debounce)
   - BlockNote editor below, loaded with the page content (dynamic import, client only, no SSR)
2. Use BlockNote's default blocks: paragraph, headings, bullet/numbered list, checklist,
   quote, code block, table, image (image upload comes in phase 6, keep the hook ready),
   plus the slash menu and drag handles.
3. Autosave: debounce ~1s after changes, PATCH content; show "Saving… / Saved / Error" status.
   Save on page leave (beforeunload / route change) if there are pending changes.
   Avoid overwriting newer content with an older response.
4. Theme of the editor follows the app theme.
5. Links to other pages: typing "[[" or a slash command "Page link" inserts a link to an existing page
   (simple version: dialog with page search). If this is too much, tell me and we skip it.

Show the plan first and mention any BlockNote limitations you find.

Acceptance criteria:
- data/process.md has a log entry for this phase and the status table is updated
- I can write with all block types, reload and see the same content
- Title edits appear in the sidebar
- No content loss when switching quickly between pages
- lint + typecheck pass
```

---

## 6-bosqich. Fayllar: cover, ikonka, rasmlar (MinIO)

```
Start by reading the project docs: CLAUDE.md, data/process.md and README.md (if it exists).
Check git status, then tell me in Uzbek in 3-5 lines where the project stands.
PHASE 6: file uploads with MinIO.
Difficulty: MEDIUM. Implement in the main session. At the end, ask the architect subagent for a short
security review of the upload endpoint only (file type, size, key, access).

Backend:
1. FilesModule: POST /api/files/presign { fileName, contentType, size } -> { uploadUrl, fileUrl }
   - allow only images (png, jpeg, webp, gif), max 5 MB, key = userId/uuid.ext
   - store a File record (id, ownerId, key, contentType, size, createdAt) — add migration
2. Configure MinIO bucket policy / or serve files via presigned GET; explain which you chose and why.

Frontend:
1. Page cover: "Add cover" button above the title, upload image or pick from a few preset gradients,
   "Change cover" / "Remove", reposition is optional.
2. Page icon: emoji picker (emoji-mart or similar) shown next to the title and in the sidebar, "Remove icon".
3. BlockNote image block: wire `uploadFile` to the presign flow so pasted/dropped images upload.

Show the plan first.

Acceptance criteria:
- data/process.md has a log entry for this phase and the status table is updated
- Cover, icon and images persist after reload
- Files larger than 5 MB or non-images are rejected with a clear message
- lint + typecheck + tests pass
```

---

## 7-bosqich. Trash va qidiruv

```
Start by reading the project docs: CLAUDE.md, data/process.md and README.md (if it exists).
Check git status, then tell me in Uzbek in 3-5 lines where the project stands.
PHASE 7: trash and search UI.
Difficulty: LOW-MEDIUM. Implement in the main session. Delegate keyboard shortcuts, texts and
small style fixes to quick-fixer. No architect needed.

Tasks:
1. Trash: popover or page listing archived pages with search, "Restore" and "Delete forever"
   (confirm dialog). Opening an archived page shows a banner with Restore / Delete forever.
2. Search: Ctrl/Cmd+K command dialog (shadcn Command) using GET /api/pages/search,
   debounced, keyboard navigation, shows icon + title + parent path, recent pages when empty.
3. Keyboard shortcuts: Ctrl/Cmd+K search, Ctrl/Cmd+\ toggle sidebar.

Acceptance criteria:
- data/process.md has a log entry for this phase and the status table is updated
- Archive -> restore -> delete forever works and the sidebar updates immediately
- Search finds pages by title and by text inside the content
- lint + typecheck pass
```

---

## 8-bosqich. Sayqallash, testlar, deploy

```
Start by reading the project docs: CLAUDE.md, data/process.md and README.md (if it exists).
Check git status, then tell me in Uzbek in 3-5 lines where the project stands.
PHASE 8: polish and production readiness.

Tasks:
Difficulty: HIGH for the review, MEDIUM for the fixes.
1. Ask the architect subagent to review the whole codebase for bugs, missing ownership checks,
   N+1 queries and unused code. Show me its findings first, then fix them in the main session after my OK.
   Delegate README updates and trivial fixes to quick-fixer.
2. Playwright e2e tests: register, create nested pages, write content, reload, archive/restore, search.
3. Empty states, 404 page, responsive layout (sidebar as drawer on mobile).
4. Dockerfiles for api and web (multi-stage), docker-compose.prod.yml, run migrations on api start.
5. Security: helmet, CORS from env, cookie flags, request size limits.
6. Update README (setup, env, commands, deploy).

Acceptance criteria:
- data/process.md has a log entry for this phase and the status table is updated
- `docker compose -f docker-compose.prod.yml up --build` runs the full app
- All tests pass
```

---

## Foydali qo'shimcha promptlar

**Xato tuzatish:**
```
Read CLAUDE.md and data/process.md first.
This error happens when <what I did>. Full error below. Find the root cause before changing code,
explain it in Uzbek, then fix it with the smallest change.
<error>
```

**Kod review (har bosqich oxirida):**
```
Read CLAUDE.md and data/process.md first.
Use the architect subagent to review the changes of this phase (git diff). Look for bugs,
security issues and things that break CLAUDE.md conventions. Show me the findings by severity,
do not change code yet.
```

**Mayda ish (Haiku'ga):**
```
Read CLAUDE.md and data/process.md first.
Use the quick-fixer subagent to fix all lint and type errors in apps/web. No other changes.
```

**Sessiyani o'rtada to'xtatishdan oldin:**
```
We stop here for now. Update data/process.md: add an "in progress" log entry with what is done,
what is left in this phase, open problems and the exact next step. Update the status table.
```

**Yangi sessiyada davom ettirish:**
```
Start by reading the project docs: CLAUDE.md, data/process.md and README.md (if it exists).
Check git status, then tell me in Uzbek in 3-5 lines where the project stands.
Continue the phase marked "in progress" from its "Next" step.
```
