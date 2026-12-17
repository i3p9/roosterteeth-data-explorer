# RTArchive

Frontend and Cloudflare-native API to explore the archived `roosterteeth.com` catalog with a YouTube-like player, instant search, bulk downloads, and a Netflix-style browsing UI.

## Stack

- **Frontend:** Vite 8 + React 19 + React Router v7 + Tailwind CSS (Cloudflare Workers Static Assets)
- **Edge API:** Hono Worker (`src/worker.js`) with edge `HTMLRewriter` OpenGraph metadata
- **Catalog & Search:** Cloudflare R2 (`cdn.rtarchive.xyz/data/v1/...` immutable JSON) + Cloudflare D1 (`rtarchive-catalog` FTS5 search, lookup, and anonymous video likes)
- **Watch History:** 100% local in-browser IndexedDB (no accounts required)

## Features

- Browsing Shows / Seasons / Episodes
- Downloading Shows / Seasons / Episodes — individually or in bulk
- Video Playback with subtitles & archived `roosterteeth.com` comments on demand
- Anonymous animated heart/love counter on videos
- Instant Filter & Full-Text Search (D1 FTS5)
- Episode Randomizer
- Soundboard — https://rtarchive.xyz/soundboard

![Screenshot 2024-06-19 at 2 10 45 AM](https://github.com/i3p9/roosterteeth-data-explorer/assets/8825262/89bb7190-9882-4aca-ac0a-cd1b0e594e85)
![Screenshot 2024-06-19 at 2 11 54 AM](https://github.com/i3p9/roosterteeth-data-explorer/assets/8825262/a0935ec1-2bdd-4954-89ae-41940063f40f)
![Screenshot 2024-06-19 at 2 13 56 AM](https://github.com/i3p9/roosterteeth-data-explorer/assets/8825262/e3b1b6bd-eabe-4e4b-8dfe-8411fcc6cad0)
![Screenshot 2024-06-19 at 2 12 34 AM](https://github.com/i3p9/roosterteeth-data-explorer/assets/8825262/5a32543a-e1f-49eb-8a1a-d9e84c4bfefb)
![Screenshot 2024-06-19 at 2 12 49 AM](https://github.com/i3p9/roosterteeth-data-explorer/assets/8825262/4ed4d2fb-2d50-4c9b-aeb2-7cda2400db30)
![Screenshot 2024-06-19 at 2 12 57 AM](https://github.com/i3p9/roosterteeth-data-explorer/assets/8825262/4fb2427f-93f6-474c-a83e-39eea33d4c20)

## Development

Zero environment variables or secrets are required to build or run locally.

```bash
pnpm install
pnpm dev        # Vite frontend on http://localhost:3000
pnpm dev:api    # Wrangler Worker API on http://127.0.0.1:8787
```

## Testing & Deployment

```bash
pnpm test              # Unit tests (FTS5, API routes, love counter, cache policy)
pnpm build             # Builds dist/client/ (<1s)
pnpm exec wrangler deploy
```

Architecture, migration record, and session handoff docs live in [docs/architecture.md](./docs/architecture.md) and [docs/handoff.md](./docs/handoff.md).
