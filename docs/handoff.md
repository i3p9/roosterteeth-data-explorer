# RTArchive — Session Handoff & Status

> **How to use this file:** Keep it short (<80 lines). Any agent starting a fresh session reads this first instead of scanning the repo. Update it whenever a milestone lands or work pauses mid-task.

## Current Production State
- **Live site:** `https://rtarchive.xyz` (Cloudflare Workers Builds: `pnpm run build` + `pnpm exec wrangler deploy`)
- **Active branch:** `feat/inside-gaming-livestreams` (UI + metadata wired locally; waiting on Archive.org upload to finish before committing/merging)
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
- **Package & Security Upgrades (`chore/upgrade-packages`):**
  - Dropped vulnerabilities from **35 → 0** (`pnpm audit` clean; `pnpm outdated` empty); upgraded to **`pnpm@12.29.0`** (`pnpm-workspace.yaml` with `allowBuilds`, `minimumReleaseAgeExclude`, `overrides`).
  - Upgraded **Tailwind CSS `3.4.3` → `4.3.5`** (`@tailwindcss/vite`), removed `postcss`/`autoprefixer`/`tailwind.config.cjs`/`postcss.config.cjs`, migrated `globals.css` & `watch.css` (`@custom-variant dark`, `@theme`, `@layer base`, `@reference`), fixed v4 opacity/flex/spacing regressions (`w-100` → `w-full` in `VideoInfo.js`, `leading-1` in `DataEpisodeContainer.js`).
  - Upgraded **React Router `7.18.8` → `8.5.5`** and **`@videojs/react` `10.0.0-beta.11` → `10.9.0`** (`VideoJS.js` updated to `{ Player, useMedia }` with native `VideoSkin` gestures).
  - Migrated **`framer-motion` → `motion` (`15.0.3`, `motion/react`)** across 13 files; replaced **`reactjs-popup`** with Headless UI `Dialog`; removed **`prop-types`**; updated patch/minor deps (`vite` `8.4.4`, `@vitejs/plugin-react` `6.3.1`, `wrangler` `4.175.0`, `react-icons` `5.7.0` with `PiArchiveBold`, `date-fns`, `fuse.js`, `react-hot-toast`, `playwright`).
  - Verified: `pnpm audit` (0 vulns), `pnpm test` (8/8 pass), `pnpm build` (503ms), Vite dev optimizer scan, and Playwright E2E + dark/light visual check across `/`, `/show/f-kface`, `/watch/f-kface-season-6-ff202`, `/download/...`, `/random`, `/inside-gaming`.

## Deferred / Future Ideas (Not Started)
- **Local-first Custom Playlists:** Store playlists in browser IndexedDB (matching Watch History in `src/app/user/history/page.js`) with optional JSON export/import — zero accounts, zero server cost.
- **External Service Cleanup (User Dashboard):** Retire MongoDB Atlas, Pinecone, Supabase, Vercel (if linked), and delete old Cloudflare Worker runtime secrets once the final commits deploy.

## Next Step
- **In progress (Archive.org upload running):** Added **Inside Gaming Livestreams** (90 net-new episodes, oldest-first `2013-11-19` → `2015-01-27` + 1 undated Chaser stream) on branch `feat/inside-gaming-livestreams`.
  - **Done:** Deduplicated local folder (moved 9 exact codec-suffix duplicates + 4 already-in-catalog videos to `~/Downloads/ig-livestreams-duplicates/`), probed all 90 MP4s (all H.264/AAC), generated & uploaded 90/90 thumbnails to R2 `images/ig/thumbs/`, enriched metadata with Funhaus Wiki dates/games + frame checks, wired `compressed_master.json`, `data/utils.js` (`formatAirDate`), `EpisodeCard.js`, `SidebarEpisodeCard.js`, `ShowSection.js`, `show/[show_slug]/page.js`, and `watch/[episode_id]/page.js` (`Games played:` line).
  - **Verified:** `pnpm test` (8/8), `pnpm build`, Playwright visual check of `/inside-gaming`, `/inside-gaming/show/livestreams` (0 broken thumbs), `/inside-gaming/watch/nRC15Z` (`Games played:` + sidebar), and live Archive.org playback on test-uploaded Ep 56 (`/inside-gaming/watch/Oda9Kx`, `readyState: 1`, `3570.57s`).
  - **Unverified / remaining:** Full 90-file upload to `archive.org/details/inside-gaming-archive` under `livestreams/` via `upload_livestreams_ia.py` (`--status` checks progress). Once all 90 files are live on Archive.org, verify `ia_upload` 90/90 count against live metadata, spot-check a couple more watch pages, then commit/PR `feat/inside-gaming-livestreams`.
- Later: local-first Custom Playlists or external service cleanup.
