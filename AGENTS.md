# AGENTS.md — RTArchive Project Rules

## 1. Token Conservation & Workflow Rules
Follow these rules on every session to keep context small, fast, and resumable:

1. **Progressive disclosure — start lean:**
   - Read `docs/handoff.md` first for current state instead of scanning the codebase.
   - Only open `docs/architecture.md` or specific source files needed for the current task.
   - Never read or glob bulky generated/local directories (`migration-data/`, `dist/`, `node_modules/`, `pnpm-lock.yaml`, `public/sitemap.xml`).
2. **Surgical tool use:**
   - Search with targeted `grep` and read narrow line ranges rather than dumping whole files.
   - Batch independent read-only calls in parallel.
3. **Document before building (multi-step tasks):**
   - For features or refactors touching >2 files, write a short step-by-step plan in `docs/handoff.md` (or a new file in `docs/<topic>.md` for large designs) before editing code, and execute one step at a time.
4. **Handoff on pause or completion:**
   - Before ending a session or switching topics, update `docs/handoff.md` with completed work, modified paths, verification status, and the exact next step so a fresh session can resume without re-exploring the repo.
   - Suggest starting a fresh session (or `/compact`) when switching to an unrelated task rather than letting context bloat.
5. **Git & deploy discipline:**
   - Never commit, push, or deploy without explicit user confirmation.
   - Always use lowercase Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `style:`, `perf:`, `refactor:`, `test:`), e.g. `fix: sort bonus season last on show pages`.

## 2. Project Boundaries (Non-Obvious Constraints)
- **Stack:** Pure Vite 8 + React 19 + React Router v7 SPA (`dist/client/`) + Hono Worker (`src/worker.js`) on **Cloudflare Free Plan ($0/mo)**.
- **Zero secrets:** No runtime or build secrets, no `nodejs_compat`, no user accounts/Supabase/Mongo/Postgres.
- **Data split (do not regress):**
  - **R2 (`cdn.rtarchive.xyz/data/v1/...`)** serves immutable catalog JSON (shows, seasons, episodes with embedded top-15 related videos, on-demand archived comments, random pools) directly to the browser — browse/watch/random pages must stay at **0 Worker catalog calls**.
  - **D1 (`rtarchive-catalog`)** is strictly for FTS5 search/autocomplete, batch UUID/`?id=` lookup, and anonymous `video_likes` (`/api/v1/love`).
- **JSX in `.js`:** Legacy files under `src/` use `.js` with JSX (handled by `jsxInJsPlugin` in `vite.config.ts`).

## 3. Commands & Docs Index
- `pnpm test` — Fast Node unit tests (`tests/archive-api.test.mjs`, `tests/public-api-cache.test.mjs`)
- `pnpm build` — Production Vite client build (~1s)
- `pnpm dev` / `pnpm dev:api` — Local Vite frontend (`:3000`) & Wrangler Worker (`:8787`)
- `pnpm test:cloudflare` — Playwright E2E smoke test against preview/live URL
- `docs/handoff.md` — Rolling session state, live config, and active checklist
- `docs/architecture.md` — Full architecture, Cloudflare free-tier budget, and migration record
