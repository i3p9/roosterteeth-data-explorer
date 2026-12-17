# RTArchive — Session Handoff & Status

> **How to use this file:** Keep it short (<80 lines). Any agent starting a fresh session reads this first instead of scanning the repo. Update it whenever a milestone lands or work pauses mid-task.

## Current Production State
- **Live site:** `https://rtarchive.xyz` (Cloudflare Workers Builds: `pnpm run build` + `pnpm exec wrangler deploy`)
- **Active branch:** `cf-native-migration` (ready to merge/push; phases 1, 2, and 3 cleanup complete)
- **Cost & Secrets:** **$0/month** Cloudflare Free tier. **Zero** build secrets and **zero** runtime secrets.
- **Bindings (`wrangler.jsonc`):**
  - `DB` → Cloudflare D1 `rtarchive-catalog` (`f08040b7-2394-4fa1-ac66-9393aec2192a`, ENAM, Read Replication enabled)
    - `episodes` (42,603 rows) + `episodes_fts` (FTS5, `prefix='2 3'`)
    - `video_likes (video_id TEXT PRIMARY KEY, likes INTEGER)`
  - `ARCHIVE_DATA` → Cloudflare R2 `images` (`https://cdn.rtarchive.xyz/data/v1/...`, 73,276 immutable JSON files, Cache Rule + Smart Tiered Cache + `ACAO: *`)
  - `ASSETS` → Vite SPA output (`dist/client/`, ~86 files)
- **Worker bundle:** ~75 KiB gzip (pure Web-standard Worker, no `nodejs_compat`)

## Recently Completed
- Migrated off Next.js + `vinext` + MongoDB Atlas + Pinecone + Supabase Auth/Postgres onto Vite 8 + React 19 + React Router v7 + Hono + Cloudflare D1/R2.
- Fixed show page season sorting (`sortSeasonsForDisplay`) so regular seasons appear latest-first and `Bonus Content` (`number: 99`) sits at the bottom.
- Kept on-demand archived `roosterteeth.com` comments (`CommentSection` via R2); retired accounts, login, and live user comments.
- Added anonymous animated `<LoveButton>` (`src/app/watch/components/LoveButton.js`) backed by D1 `GET`/`POST /api/v1/love` (`src/api/loveApi.js`), and polished its focus/hover highlight, fill-wave/face alignment, contrast, and padding to match `<DownloadButton>`.
- Fixed Vite 8 dev dependency scanning for legacy JSX-in-`.js` files (`optimizeDeps.rolldownOptions.moduleTypes` in `vite.config.ts`).
- Pruned dead files, stale docs, and 445+ total npm packages across Phases 2–3.

## Deferred / Future Ideas (Not Started)
- **Local-first Custom Playlists:** Store playlists in browser IndexedDB (matching Watch History in `src/app/user/history/page.js`) with optional JSON export/import — zero accounts, zero server cost.
- **External Service Cleanup (User Dashboard):** Retire MongoDB Atlas, Pinecone, Supabase, Vercel (if linked), and delete old Cloudflare Worker runtime secrets once the final commits deploy.

## Next Task: Package & Security Upgrades (Fresh Branch `chore/upgrade-packages` off `main`)
- **Goal:** Audit security vulnerabilities, remove dead/unmaintained React packages, and upgrade frontend dependencies cleanly in a dedicated PR separate from `cf-native-migration`.
- **Plan / Steps (execute one step at a time, verifying build/tests between major bumps):**
  1. **Audit & baseline:** Run `pnpm audit` and `pnpm outdated`; note any CVEs and update safe patch/minor packages (plus `caniuse-lite` / `wrangler` / `vite` / `@videojs/react` if stable `10.0.0` is out). Check whether to keep `engines.node` at `24.x` (Cloudflare Workers Builds default) or widen to `>=24`.
  2. **Remove dead/abandoned packages:**
     - Remove `prop-types` (ignored in React 19; delete imports/declarations in `NavBar.js`, `UnavailableEpisode.js`, `FiltertedShowListBulk.js`, `PrimaryButton.js`).
     - Replace `reactjs-popup` (unmaintained since 2020) with Headless UI `Dialog` in `DownloadHelpPopUp.js`, `SearchEpisodeContainer.js`, and `src/app/random/page.js` (also remove unused `reactjs-popup/dist/index.css` import in `src/app/download/[show_slug]/season/[season_id]/page.js`).
  3. **Migrate `framer-motion` → `motion` (`motion/react`):** Swap package and imports across ~11 files; verify `<LoveButton>` animations & bursts.
  4. **Major framework upgrades (test each carefully):**
     - **React Router `7.x` → `8.x`:** Check breaking changes, update, and verify client routing (`/`, `/show/:slug`, `/watch/:id`, `/search`, `/download`, `/random`, `/inside-gaming`).
     - **Tailwind CSS `3.4.x` → `4.x` (`@tailwindcss/vite`):** Migrate `tailwind.config.cjs` + `src/app/globals.css` + `src/app/watch/[id]/watch.css` to CSS-first `@import "tailwindcss"`, drop `postcss`/`autoprefixer` if unused, and verify dark/light mode styling and `@apply` component classes visually.
  5. **Final checks:** Re-run `pnpm audit`, `pnpm test`, `pnpm build`, Vite dev dependency scan (`pnpm dev`), and `pnpm test:cloudflare` (or local preview smoke check).
- **Modified Files:** *(none yet — starts clean off `main`)*
- **Verification:** `pnpm audit && pnpm test && pnpm build` + visual dark/light check on `/`, `/show/...`, `/watch/...`, `/download`, `/random`
- **Blockers / Open Questions:** Confirm whether user wants Node bumped to `26.x` locally or kept at `24.x` / `>=24` for Cloudflare Workers Builds compatibility.
