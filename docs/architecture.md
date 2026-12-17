# RTArchive Architecture & Migration Plan (v2 — Locked)

> **Purpose:** Living reference & handoff document for migrating `browse-rt` (`rtarchive.xyz`) off Next.js + MongoDB + Pinecone + Supabase onto a fast, **$0/month Cloudflare Free-tier** architecture.
> **Status:** Complete & Live (Phases 1, 2, and 3 Polish/Cleanup complete).
> **Branch:** `cf-native-migration` (branched off `main` @ `1831278`).

---

## 1. Locked Decisions & Guiding Principles

1. **Content is archived and immutable.** No new Rooster Teeth shows, seasons, episodes, archived comments, or recommendation vectors will ever be added. Everything exploits precomputation and 1-year immutable CDN caching.
2. **Stay strictly on the Cloudflare Free Plan ($0/month).** Zero ads, zero revenue. Every quota (Workers 100K reqs/day, D1 500 MB & 100K writes/day, R2 10 GB & 1M Class A/mo) is budgeted explicitly.
3. **R2-first for immutable read-by-key data + minimal D1 for dynamic queries:**
   - **R2 (`images` bucket → `cdn.rtarchive.xyz/data/v1/...`)** with a **Cloudflare Cache Rule** (`Eligible for cache` for `.json`), **Smart Tiered Cache** (free), `Cache-Control: public, max-age=31536000, immutable`, and `Access-Control-Allow-Origin: *`:
     - `master.json` (423 shows)
     - `shows/{show_slug}.json` (show metadata + seasons list)
     - `seasons/{season_uuid}.slim.json` & `.full.json` (+ `seasons-by-slug/{season_slug}.full.json` for `/download/[show_slug]/season/[season_id]`)
     - `episodes/{slug}.json` (verbatim Mongo doc + **ordered top-15/20 related episode summaries embedded inside**)
     - `comments/{video_id}.json` (latest 100 top-level archived RT comments + up to 50 replies/thread, loaded **on demand**; 404 = no comments)
     - `random/{channel_id}.json` (compact per-channel list so `/random` makes **0 Worker calls & 0 D1 reads**)
   - **Cloudflare D1 (`rtarchive-catalog`)** — intentionally small & lean:
     - Full-text **Search** & **Autocomplete** (`episodes_fts` + slim `episodes` lookup table with `doc_json`)
     - **Non-slug lookups**: batch `?uuid=a,b,c` (Continue Watching / Liked Videos) and legacy `?id=52804` / `52804-bonus` (honoring `type` / `-bonus`!)
     - Phase 1 backwards compatibility for any existing `/api/v1/*` routes until Phase 2 switches the frontend to fetch `/data/v1/...` directly from `cdn.rtarchive.xyz`.
   - **Pinecone** → **Retired completely.** Fetch all vectors once, compute top-20 cosine similarity locally (deterministic, excludes self, preserves similarity order), and embed into episode JSON + D1.
   - **User/Auth/Likes/Live Comments (Supabase Auth + Postgres `live_comments`, `liked_videos`)** → **Lowest priority.** Untouched during Phase 1; security holes documented for Phase 3.
4. **Frontend migration off Next.js (Phase 2 — after DB + R2 + API are verified):**
   - **Vite + React 19 + React Router SPA** served via Cloudflare Static Assets + **Hono API** inside existing `cloudflare.worker.js`.
   - Watch/show pages make **0 Worker calls** (fetching versioned JSON directly from `cdn.rtarchive.xyz`).
   - Edge `HTMLRewriter` (optional/lightweight, or crawler-only to save Worker reqs) injects `<title>`, OpenGraph meta tags, and `<link rel="preload">` hints on `/show/*` and `/watch/*`.
   - Delete 132 MB of static JSON (`public/shows/` + dead `public/shows_by_slug/`) from Git.

---

## 2. Current Codebase Audit (Baseline `main` @ `1831278`)

### 2.1 Why Next.js Is Mostly Dead Weight
- Running Next.js 15.5.29 + `vinext` 1.4.5 + `@vitejs/plugin-rsc` + beta `@cloudflare/vite-plugin` + beta `cf` CLI + `patches/tr46@5.1.1.patch`.
- **~95% of pages are already `"use client"`**: `/`, `/watch/[id]`, `/search`, `/random`, `/download/*`, `/soundboard`, `/inside-gaming/*`, `/login`, `/user/account`, `/user/history`, `/health`.
- **Only 1 Server Component page:** `src/app/show/[showuuid]/page.js` (`force-static`, solely for OG tags + initial season episodes).
- **Only 1 Server Action file:** `src/app/login/actions.js` (`loginWithEmail` / `loginWithGoogle` — trivial `supabase.auth` wrappers that work client-side).
- `next/image` is only in 3 files (`NavBar.js`, `ShowInfo.js`, `EmailShortcut.js`) with `unoptimized: true`; `AdaptiveImage.js` is unused. `next/font/local` only loads `Mona-Sans.woff2`.

### 2.2 Local Static Data Verification (Pre-Live Audit)
Verified across `public/shows/` (1,703 files, 66 MB):
- **423 shows**, **1,280 seasons**, **41,805 records**: **41,359 `episode`** + **446 `bonus_feature`**.
- **CRITICAL: 401 numeric `id`s collide** between an `episode` and a `bonus_feature`! `id` CANNOT be `PRIMARY KEY`.
- **CRITICAL: Bonus features have different attribute keys** (`parent_content_id`, `parent_content_slug`, `parent_content_title`, `parent_content_type`) and NO `season_id` / `season_slug` / `show_slug` / `show_title`.
- **Schema differences vs MongoDB:**
  - `VideoInfo.js:85` reads `episode.attributes.comments` (Mongo-only).
  - `RelatedVideos.js:57` reads `episode.attributes.channel_title` (Mongo-only).
- **Channel skew:** Top channels in local JSON: `rooster-teeth` (11,738), `achievement-hunter` (10,734), `funhaus` (5,312), `friends-of-rt` (4,269), `kinda-funny` (2,821).
- **Unused duplicate weight:** `public/shows_by_slug/` (66 MB, 1,703 files) has **0 references** in `src/`.
- **Legacy external Worker:** `src/data/utils/api.js:61` calls `https://roosterteeth.fhm.workers.dev/random?channel=...` instead of `/api/v1/random`.
- **Frontend `/api/v1/*` parameter usage verified:**
  - `/api/v1/episode`: `?slug=`, `?uuid=` (CSV batch); `?id=` (legacy numeric / IA item links)
  - `/api/v1/episode/[uuid]`: CSV UUID batch (MyAccount liked videos)
  - `/api/v1/episodes`: `?season_id=`, `?show_id=`, **`?season_slug=`** (used by `download/[show_slug]/season/[season_id]/page.js:49`)
  - `/api/v1/season`: `?uuid=` (watch page sidebar)
  - `/api/v1/search`: `?q=`, `?channel_key=`, `?limit=`
  - `/api/v1/autocomplete`: `?q=`, `?limit=`
  - `/api/v1/recommendation`: `?uuid=`, `?limit=`
  - `/api/v1/comments`: `?video_id=`, `?limit=`, `?page=`
  - `/api/v1/threads`: `?parent_id=`, `?limit=`, `?page=`
  - `/api/v1/subtitle`: `?url=https://archive.org/...`

### 2.3 Security & Hygiene Issues (Tracked for Phase 3 / API Cleanup)
1. **`src/lib/auth.js` (`verifyJWT`)**: Decodes JWT without verifying cryptographic signature.
2. **`src/app/api/v1/new-comments/route.js:22`**: Trusts `user_id` and `user_name` from request body instead of verified JWT `sub`.
3. **`src/app/api/v1/like/route.js`**: Mutates `liked_videos` via unauthenticated `GET`.
4. **`src/app/api/v1/liked-videos/route.js`**: Exposes any `userId`'s likes with no auth check.
5. **`src/app/api/v1/episode/route.js`**: Ignores `hasBonus` from `extractEpisodeInfoFromIAItemName`, so `?id=` can return 2 colliding docs (episode + bonus).

---

## 3. Target Architecture & Cloudflare Free-Tier Budget

```
                          ┌────────────────────────────────────────┐
                          │           Browser (User)               │
                          │  Vite + React 19 SPA + IndexedDB hist  │
                          └─────────┬────────────────────┬─────────┘
                                    │                    │
       Static App Assets (FREE)     │                    │ Versioned JSON + Media
       + Search/Autocomplete/Lookup │                    │ (Cache Rule + Tiered Cache)
       (/api/v1/*)                  │                    │ 0 Worker reqs, 0 D1 reads
                                    ▼                    ▼
                  ┌─────────────────────────┐  ┌──────────────────────────────┐
                  │ Cloudflare Worker       │  │ cdn.rtarchive.xyz            │
                  │ roosterteeth-data-      │  │ R2 Bucket: `images`          │
                  │ explorer                │  │  • Existing media (5.21 GB)  │
                  │                         │  │  • /data/v1/master.json      │
                  │ • Static Assets (FREE)  │  │  • /data/v1/shows/{slug}.json│
                  │ • Hono API mounted in   │  │  • /data/v1/seasons/...json  │
                  │   cloudflare.worker.js  │  │  • /data/v1/episodes/{s}.json│
                  │   (search, autocomplete,│  │    (w/ embedded top-15 recs) │
                  │    batch uuid, id, sub) │  │  • /data/v1/comments/{v}.json│
                  │ • Optional HTMLRewriter │  │  • /data/v1/random/{ch}.json │
                  │   (OG tags / preloads)  │  │  Headers: immutable 1yr +    │
                  └────────────┬────────────┘  │  Access-Control-Allow-Origin:*│
                               │ Native D1     └──────────────────────────────┘
                               ▼
                  ┌─────────────────────────┐  ┌──────────────────────────────┐
                  │ Cloudflare D1           │  │ Supabase (Phase 1: untouched)│
                  │ rtarchive-catalog       │  │  • Auth (Google / Magic Link)│
                  │ (lean search + lookup)  │  │  • Postgres (low priority):  │
                  │ • episodes (doc_json +  │  │    live_comments,            │
                  │   minimal indexes)      │  │    liked_videos              │
                  │ • episodes_fts (FTS5)   │  └──────────────────────────────┘
                  └─────────────────────────┘
```

### Cloudflare Free-Tier Budget (Verified Dec 2026)

| Service | Free Limit | Real Baseline / Projected Usage | Notes |
|---|---|---|---|
| **R2 Storage (`images`)** | **10 GB** | **5.21 GB used** (140.52k files) + ~0.35–0.45 GB new JSON ≈ **~5.65 GB** | >4 GB free headroom! |
| **R2 Class A (PUT/LIST)** | **1,000,000 / mo** | Current: **4/mo** + one-time upload ~55K–85K JSONs (~6–9% of 1 mo) | One-time upload; ~0/mo ongoing. |
| **R2 Class B (GET)** | **10,000,000 / mo** | Current: **3.23k in 16 days** (~6.5k/mo) | **MUST add Cache Rule** on `cdn.rtarchive.xyz/data/*` (`.json` is NOT cached by default!) + enable Free Smart Tiered Cache. |
| **Workers Requests** | **100,000 / day** | Phase 2 Show & Watch pages: **0 Worker calls** (only Search, Autocomplete, batch UUID/ID fallback, Subtitles, optional crawler OG). | Remember: Worker Cache API hits STILL count against 100K/day; CDN-cached R2 & Static Assets do NOT! |
| **D1 Storage** | **500 MB / DB** (5 GB acct) | `rtarchive-catalog` ~80–120 MB (verbatim `doc_json` + minimal indexes + FTS5) | ~4x headroom. |
| **D1 Rows Read** | **5,000,000 / day** | Search + Autocomplete + rare UUID/ID lookups (NO `ORDER BY RANDOM()`, NO season/episode/comment D1 reads in Phase 2!). | Very safe. |
| **D1 Rows Written** | **100,000 / day** | **Runtime: ~0/day.** *One-time seed:* D1 counts every index entry + FTS5 token as written rows (~4–6× row count). **Seed script MUST be chunked & resumable across UTC days.** | Build resumable checkpointing from day 1. |

---

## 4. Database & R2 Storage Design (v2 — Bug-Fixed)

### 4.1 Cloudflare D1 Schema (`rtarchive-catalog`)

Key fixes incorporated from code review:
- **SQLite `rowid` PK** (NOT RT's `id`, because 401 numeric IDs collide between `episode` and `bonus_feature`).
- **Verbatim `doc_json TEXT NOT NULL`** preserves 100% of MongoDB fields (including bonus `parent_content_*`, `attributes.comments`, `attributes.channel_title`, and any undocumented fields) — zero silent API drift.
- **Minimal secondary indexes only** (every index multiplies D1 write quota during seeding!):
  - Only columns actually queried by D1 endpoints.
  - No `ORDER BY RANDOM()` (random spins use static R2 `/data/v1/random/{channel_id}.json`, or dense `(channel_id, channel_seq)` if ever needed server-side).
- **Safe FTS5 (`episodes_fts`)**:
  - `prefix='2 3'` for fast autocomplete.
  - Filter by `channel_slug` via `JOIN episodes e ON e.rowid = episodes_fts.rowid WHERE e.channel_slug = ?` (NOT `UNINDEXED` FTS filter).
  - Server-side query sanitizer quotes every token (`"tok1" "tok2"`) so bare `NOT`, `OR`, `"`, `-`, `*` never cause FTS5 syntax errors.
  - Enforce minimum query length (2 chars) for autocomplete.
  - Use `env.DB.withSession("first-unconstrained")` to actually leverage D1 Read Replication.

```sql
CREATE TABLE episodes (
    rowid INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid TEXT NOT NULL UNIQUE,
    rt_id TEXT NOT NULL UNIQUE,      -- stringified Mongo id: "52804" or "1580-bonus" (0 collisions verified in Mongo!)
    type TEXT NOT NULL,              -- 'episode' or 'bonus_feature'
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    channel_slug TEXT,
    doc_json TEXT NOT NULL           -- exact Mongo document (minus _id, preserving original int/string id)
);

-- Minimal indexes: only what D1 actually queries (uuid, rt_id, slug are already indexed via UNIQUE)
CREATE INDEX idx_episodes_channel_slug ON episodes(channel_slug);

-- Note: If Phase 1 needs D1 to also serve /episodes?season_id=... & ?show_id=... & ?season_slug=...
-- BEFORE Phase 2 switches the frontend to R2, we can either:
--   (a) Have Hono read /data/v1/seasons/{id}.full.json directly from R2 binding (0 D1 indexes needed!), OR
--   (b) Add season_id/show_id indexes only if needed.
-- Option (a) via R2 binding is MUCH cleaner: zero extra D1 indexes & single-day/two-day D1 seed!

CREATE VIRTUAL TABLE episodes_fts USING fts5(
    title,
    content='episodes',
    content_rowid='rowid',
    tokenize='unicode61 remove_diacritics 2',
    prefix='2 3'
);
```

*Why Option (a) (Hono reads season/show/episode/comment/random JSON via R2 binding in Phase 1, and Phase 2 browser reads `cdn.rtarchive.xyz` directly) is a game-changer:*
- D1 only needs **3 secondary indexes** (`uuid` unique, `slug`, `(rt_id, type)`, `channel_slug`) instead of 8!
- Cuts D1 seed write volume by **more than half** and keeps D1 ultra-lean!
- Guarantees Phase 1 API and Phase 2 direct-CDN fetches serve the **exact same R2 JSON artifacts**!

### 4.2 R2 Static JSON Layout (`images` bucket → `cdn.rtarchive.xyz`)

**Required Cloudflare Dashboard config (one-time before Phase 2):**
1. **Cache Rule** on `cdn.rtarchive.xyz`: When URI Path starts with `/data/`, set **Eligible for cache** + Edge TTL respects origin (`max-age=31536000`).
2. **Smart Tiered Cache**: Enable (free) on the `rtarchive.xyz` zone.
3. **CORS on R2 `images` bucket**: Allow `GET, HEAD` from `*` (public immutable data, no credentials; avoids `Vary: Origin` cache poisoning between `dev.rtarchive.xyz` and `rtarchive.xyz`).

**Versioned object paths (`/data/v1/...`, `Cache-Control: public, max-age=31536000, immutable`):**
- `/data/v1/master.json` — All shows (from MongoDB `shows`, matching `master.json` shape).
- `/data/v1/shows/{show_slug}.json` — Show doc + ordered list of seasons.
- `/data/v1/seasons/{season_uuid}.slim.json` — Episode cards for show browsing & watch sidebar (omits bulky `archive.files`).
- `/data/v1/seasons/{season_uuid}.full.json` — Full Mongo episode docs (for `/api/v1/episodes` & `/download` pages).
- `/data/v1/seasons-by-slug/{season_slug}.full.json` — Full Mongo episode docs keyed by `season_slug` (for `/download/[show_slug]/season/[season_id]`).
- `/data/v1/shows-episodes/{show_uuid}.full.json` — Full episodes for a whole show (for `/download/[show_slug]` total size / bulk download).
- `/data/v1/episodes/{slug}.json` — Full Mongo episode doc **plus** `related: [...]` (ordered top-15 similar episode summaries computed locally from Pinecone vectors, self excluded!).
- `/data/v1/comments/{video_id}.json` — Archived RT comments (latest 100 top-level + up to 50 replies per thread). Not uploaded if 0 comments; UI treats `404` as "no comments".
- `/data/v1/random/{channel_id}.json` — Compact array of `{ id, uuid, type, attributes: { title, slug } }` for every episode in that channel (~200–400 KB gzipped for largest channel) → `/random` picks 10 in the browser with **0 Worker calls & 0 D1 reads**.

---

## 5. Phase 1 API Routing & Parity Safety

- **Mount Hono inside existing `cloudflare.worker.js`** (NO second Worker in Phase 1 — avoids custom-domain precedence bugs and keeps rollback to a single deploy!).
- **Endpoint mapping (Phase 1 backwards-compatible `/api/v1/*`):**
  - `/api/v1/show`, `/api/v1/episodes`, `/api/v1/season`, `/api/v1/recommendation`, `/api/v1/comments`, `/api/v1/threads`, `/api/v1/random`: served from **R2 binding** (same `/data/v1/...` objects) with Cache API in front.
  - `/api/v1/episode` (`?slug=`, `?uuid=`, `?id=`) & `/api/v1/episode/[uuid]`: `?slug=` from R2 (or D1), `?uuid=` CSV & `?id=` (honoring `-bonus`!) from **D1**.
  - `/api/v1/search` & `/api/v1/autocomplete`: **D1 FTS5** with safe token quoting, minimum length check, channel join, and `Cache-Control: public, s-maxage=86400`.
  - `/api/v1/subtitle`: archive.org proxy (unchanged).
  - `/api/v1/new-comments`, `/api/v1/like`, `/api/v1/liked-videos`: pass through to existing routes untouched in Phase 1.
- **Parity & Rollback Gate (mandatory before switching traffic):**
  - Replay-and-diff script runs a representative sample of real `/api/v1/*` URLs (shows, seasons, episodes, bonus features, recommendations, comments, search, autocomplete, random) against **live MongoDB/Postgres/Pinecone** vs **new R2/D1 Hono Worker** and diffs JSON shape + fields.
  - Benchmark cold & warm latencies (including from outside US primary region for D1).
  - Keep MongoDB, Pinecone, and Postgres untouched until parity & latency pass.

---

## 6. Execution Checklist & Progress Tracker

### Phase 1A — Read-Only Live Data Audit (COMPLETE — 2026-12-16)
- [x] Audit MongoDB (`shows`, `episodes`): exact counts, document types, field union (especially Mongo-only fields vs `public/shows/`), duplicate `id` / `slug` / `uuid` checks, season coverage.
- [x] Audit Pinecone: index stats (vector count, dimension, namespace, ID format), verify bulk list/fetch capability for one-time local similarity computation.
- [x] Audit Postgres (`comments`, `live_comments`, `liked_videos`, `search_history`): exact table sizes, row counts, distinct `video_id` count in `comments`, max/avg comments & replies per video, check if `search_history` has recent/useful data.
- [x] Record exact audit results in Section 7 below before writing export scripts.

### Phase 1B — Export, Local Recommendation Compute & Seed (D1 + R2) (IN PROGRESS)
- [x] Write idempotent export scripts under `scripts/migrate/` (output to gitignored `migration-data/`).
- [x] Export MongoDB `shows` (423), `episodes` (42,603), `seasons` (1,212), `seasons_old` (1,276) — 6.8s.
- [x] Bulk-fetch all 42,155 × 384 Pinecone vectors (0 missing, 34s) → compute exact ordered top-20 cosine neighbors locally via Apple Accelerate BLAS (2.3s, self excluded).
- [x] Export Postgres archived `comments` → 27,230 per-video JSON files (`749,102` top-level + `246,128` replies, 432.79 MB, 51s).
- [x] Generate all `/data/v1/...` JSON bundles (**73,276 files / 832.58 MB total** including comments; reconciled 1,293 seasons; episodes w/ compact top-15 embedded related cards = 245.32 MB).
- [x] Create D1 `rtarchive-catalog` (`f08040b7-2394-4fa1-ac66-9393aec2192a`, ENAM), lean schema (91.4 MB local benchmark, exact 3 writes/row), run Day-1 seed (**16/22 chunks = 32,000 episodes, 96,006 writes**).
- [x] Run Day-2 D1 resume: remaining 6 chunks (31,809 writes, total 127,815 writes across 22/22 chunks = 42,603 episodes) + `fts-rebuild.sql` (2.5s).
- [x] Upload `/data/v1/...` to R2 `images` bucket via `node scripts/migrate/upload-r2.mjs` (73,276 files / 832.58 MiB in 22m 19s); configure Cloudflare Cache Rule (`cdn.rtarchive.xyz`), Smart Tiered Cache (free), R2 CORS (`Access-Control-Allow-Origin: *`), and D1 Read Replication.

### Phase 1C — Mount Hono API in `cloudflare.worker.js` + Parity Testing (VERIFIED — READY TO DEPLOY)
- [x] Add `DB` (`rtarchive-catalog`) & `ARCHIVE_DATA` (`images`) bindings + `ARCHIVE_API_BACKEND=cloudflare` rollback flag in `cloudflare.config.ts`.
- [x] Implement safe FTS5 query helper (`src/api/fts.js`) and Hono archive API (`src/api/archiveApi.js`) backed by R2 + D1 (`DB.withSession()`).
- [x] Mount Hono in `cloudflare.worker.js`, extend `publicApiCache.js` for comments/threads/search/autocomplete, update `Comment.js` to use embedded replies, and point `src/data/utils/api.js` `/random` to `/api/v1/random`.
- [x] Add unit tests (`tests/archive-api.test.mjs`) and replay-and-diff parity script (`scripts/migrate/verify-parity.mjs`).
- [x] Run live replay-and-diff parity script (`verify-parity.mjs`) against `https://rtarchive.xyz` vs remote Cloudflare D1+R2 Worker: **14/14 PASS** (both cold & warm passes).
- [x] Benchmark cold/warm latencies (D1 cold queries 3–6× faster than MongoDB Atlas: search 108ms vs 354ms, autocomplete 76ms vs 457ms, id lookup 85ms vs 514ms; warm cache hits 57–97ms, comments 72ms vs 269ms Postgres; switched `/random` channel pool to `getCachedMap`).
- [x] Verify full production build (`vite build && check-prerender.mjs`: 423 show snapshots, 434 routes, 0 errors).
- [x] User deploys & monitors on Cloudflare before retiring MongoDB/Pinecone connections.

### Phase 2 — Frontend Migration Off Next.js (COMPLETE & LIVE)
- [x] Migrated React UI to Vite 8 + React 19 + React Router v7 (Cloudflare Static Assets via `wrangler.jsonc` + `src/worker.js`).
- [x] Switched Home, Show, Season, Watch (episode + embedded top-15 related videos), Random, Download Show/Season, and on-demand Archived Comments to fetch `/data/v1/...` directly from `cdn.rtarchive.xyz` (**0 Worker API calls verified on all of those pages!**).
- [x] Switched archived comments (`CommentSection`) to load on demand (graceful 404 = no comments).
- [x] Added edge `HTMLRewriter` (`src/api/ogRewriter.js`) for OpenGraph metadata + CDN preload hints on `/show/*` and `/watch/*`.
- [x] Removed Next.js, `vinext`, `@vinext/cloudflare`, `@vitejs/plugin-rsc`, `cf`, `mongodb`, `@pinecone-database/pinecone`, `@supabase/ssr`, `next-themes`, `patches/tr46@5.1.1.patch` (**-339 packages**), and **132 MB** of `public/shows/` + `public/shows_by_slug/` from Git.
- [x] User updated Cloudflare Workers Builds deploy command (`pnpm build` + `pnpm exec wrangler deploy`) and deployed live to `https://rtarchive.xyz`.

### Phase 3 — Read-Only Archive Polish, Whimsical Love Button & Full Cleanup (COMPLETE)
- **Architectural decision:** Because RTArchive is a static read-only video archive with no new content being added, user accounts, Supabase Auth, login flows, and live site comments (`live_comments`) were intentionally retired instead of migrated. This eliminates all remaining external databases, removes `pg` + `nodejs_compat`, requires **zero Worker secrets**, and eliminates the old auth/comment security surface entirely.
  - *Future idea (documented, not built yet):* Local-first custom playlists stored in browser IndexedDB (matching the existing zero-account Watch History architecture) with JSON export/import if users ever want playlists without accounts.
- [x] Fixed show page season sorting (`sortSeasonsForDisplay`) so regular seasons appear latest-first (e.g. `Season 6` on `/show/f-kface`) and `Bonus Content` sits cleanly at the bottom of the selector instead of taking the default slot.
- [x] Kept on-demand archived `roosterteeth.com` comments (`CommentSection` via R2); removed live user comments (`UserCommentSection`), login/account routes, Supabase client, and Postgres client (`pg`).
- [x] Added whimsical anonymous `<LoveButton>` (Josh Comeau-inspired glossy SVG heart that fills over 5 clicks, bursts with particles, and resets) backed by a single D1 table `video_likes (video_id TEXT PRIMARY KEY, likes INTEGER)` via `GET`/`POST /api/v1/love` (`src/api/loveApi.js`, `Cache-Control: no-store`).
- [x] Removed `nodejs_compat` from `wrangler.jsonc`, uninstalled `@supabase/supabase-js`, `pg`, `axios`, `lodash`, `clsx`, `react-infinite-scroll-component`, `eslint`, `@types/react` (**-106 more packages**), deleted all dead auth/UI components, obsolete migration export scripts, stale root docs, and `browser-audit/` (~250 MB).
- [x] Verified: Vite build **<1s**, pure Web-standard Worker bundle **75 KiB gzip** (down from 1,532 KiB!), **0 runtime/build secrets**, **8/8 unit tests** passing, and full Playwright smoke test passing.

---

## 7. Phase 1A Audit Findings (Recorded 2026-12-16 via `scripts/audit-live-data.mjs`)

### 7.1 MongoDB (`roosterteeth_site`)
- **Collections:** `shows` (423), `episodes` (42,603), `seasons` (1,212), `seasons_old` (1,276), `episodes_test` (42,603), `users` (154,638).
- **`shows` (423):** 100% 1:1 match with `src/data/master.json` (0 missing either way, 0 duplicate slugs/UUIDs).
- **`episodes` (42,603 — 798 MORE than `public/shows/`'s 41,805!):**
  - Breakdown: **42,156 `episode`** + **447 `bonus_feature`**.
  - **Integrity:** `0` duplicate UUIDs, `0` duplicate slugs, `0` duplicate `id`s, `0` missing `slug` / `season_id` / `show_id` / `channel_id`.
  - **Critical ID type finding:** Regular episodes have **integer** `id` (e.g., `52804`), while bonus features in MongoDB have **string** `id` (e.g., `"1580-bonus"`). Store `rt_id TEXT NOT NULL UNIQUE` in D1 and preserve original `id` type inside `doc_json`. (Also fixes existing `?id=1580-bonus` lookup bug!)
  - **Season count:** **1,289** distinct `season_id`s / `season_slug`s in `episodes` (vs 1,280 in `public/shows/` — Phase 1B export will reconcile the 9 extra seasons from MongoDB so nothing is lost).
  - **Payload sizes:** Total full JSON = **59.16 MB**; slim JSON (without `archive.files`) = **40.96 MB**.
  - **Archive stats:** `40,729` with `archive.id`, `1,114` `status: "dark"`, `3,141` `has_subtitle`, `27,240` with `attributes.comments > 0`.
  - **Extra archive keys preserved via `doc_json`:** `alt_links`, `files`, `has_subtitle`, `id`, `reason`, `status`, `subtitle_error`, `subtitle_status`.
  - **Top channels:** `rooster-teeth` (11,742), `achievement-hunter` (10,734), `funhaus` (5,312), `friends-of-rt` (4,269), `kinda-funny` (2,821), `f-kface` (2,487), `inside-gaming` (1,765), `death-battle` (1,482).

### 7.2 Pinecone
- **Record count:** **42,155** vectors in namespace `""`, **dimension 384** (~64.7 MB raw Float32 in memory!).
- **Bulk export supported:** `listPaginated` = **`true`**, `fetch` with values = **`true`**.
- **Actionable takeaway:** We can list + fetch all 42,155 vectors once (~422 list calls + ~422 batch fetches of 100) and compute exact ordered top-20 cosine neighbors locally in seconds—zero 42K query storm, self-excluded, deterministic, similarity-ordered.

### 7.3 PostgreSQL (Supabase)
- **`comments` (archived RT comments):**
  - Disk size: **275 MB** (`223 MB` table + `52 MB` indexes).
  - Total rows: **1,040,252** (`749,102` top-level + `291,150` replies) across **27,280 distinct `video_id`s** (`27,230` with top-level comments).
  - **Reply depth:** `0` replies nested deeper than 1 level (strictly flat 2-level tree: parent → replies!).
  - **Distribution:** `max_top_per_video = 100`, `videos_over_100 = 0`, `avg_top_per_video = 27.5`, `avg_comment_chars = 107.3`.
  - **R2 projection:** ~27,280 JSON files, ~220–260 MB raw JSON total (fits easily in the 4.79 GB remaining free space on `images` R2 bucket).
- **Live user tables (all tiny):**
  - `live_comments`: **13 rows** (last activity: Feb 13, 2025)
  - `liked_videos`: **12 rows** (last activity: Feb 13, 2025)
  - `search_history`: **98 rows** (active through Dec 16, 2026)
  - `auth.users`: **14 users**
- *(Note: Postgres also holds legacy unused copies of `episodes`, `files`, `seasons`, `shows` totaling ~55 MB.)*
