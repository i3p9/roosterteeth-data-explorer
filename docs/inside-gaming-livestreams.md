# Inside Gaming Livestreams — Plan & Runbook

Goal: add a **Livestreams** section (`show_slug`: `livestreams`, ~100–150 files, ~150 GB) to the standalone Inside Gaming archive (`/inside-gaming`).

## How Inside Gaming works right now

- **Catalog:** `src/app/inside-gaming/data/compressed_master.json` (17 shows, 538 episodes, all `.mp4`).
  Top-level shape is an array of single-element arrays: `[ [{ show_name, show_slug, episodes: [...] }] ]`.
- **Show display names:** `src/app/inside-gaming/data/utils.js` (`showData` array + `getProperShowName`).
- **Video URLs:** `src/app/inside-gaming/utils/episodeUtils.js` (`constructVideoUrl`) builds:
  `https://archive.org/download/inside-gaming-archive/<show_slug>/<file_name>` using `encodeURI()`.
- **Thumbnails:** `EpisodeCard.js` and `SidebarEpisodeCard.js` both build:
  `https://cdn.rtarchive.xyz/ig/thumbs/<file_name with .mp4 replaced by .jpg>`.
  Note that thumbnails sit in a flat folder (`ig/thumbs/`) in the Cloudflare R2 `images` bucket without a `<show_slug>` subfolder.

### Episode object schema

Every entry in `episodes` matches:

```json
{
  "title": "Clean display title",
  "episode": 1,
  "air_date": "2014-05-12",
  "file_name": "filename.mp4",
  "file_size": 1234567890,
  "resolution": 720,
  "id": "aB3x9K",
  "duration": 3600
}
```

- `air_date` is `"YYYY-MM-DD"` when a date is parseable from the filename, otherwise `"N/A"`.
- `duration` is integer seconds; `resolution` is video height in pixels (e.g. `720`, `1080`).
- `id` is a unique 6-character alphanumeric string across all shows in `compressed_master.json`.

## Prerequisites (local machine)

- Already installed: `ffmpeg` (`/opt/homebrew/bin/ffmpeg`), `ffprobe` (`/opt/homebrew/bin/ffprobe`), `rclone` (`/opt/homebrew/bin/rclone`), local `wrangler` (`pnpm exec wrangler`).
- Not installed yet: Internet Archive CLI (`ia`).
  Install before Step 4 (`brew install internetarchive` or `pipx install internetarchive`), then run `ia configure` with the owner account for `inside-gaming-archive`.

## Steps

### 1. Inspect the downloaded folder
Once the local download finishes:
- Point the session to the local folder path.
- Inventory file count, total size, file extensions, and raw filenames.
- Check for three things before touching Archive.org:
  1. **Non-MP4 files or non-browser codecs** (`.mkv`, `.flv`, `.ts`, HEVC/VP9 in MP4, etc.). HTML5 `<video>` and the thumbnail replacement (`.replace(".mp4", ".jpg")`) assume `.mp4` with H.264/AAC. Remux with `ffmpeg -c copy` if codecs are already H.264/AAC, or note if any need transcoding or player changes.
  2. **URL-unsafe characters in filenames** (`#`, `?`, `%`, `&`). `encodeURI()` in `episodeUtils.js` does not encode `#` or `?`. Either sanitize filenames before upload or switch `constructVideoUrl` to `encodeURIComponent` per segment (and keep R2 thumbnail keys consistent).
  3. **Filename collisions** against the existing 538 `file_name` values in `compressed_master.json`, because `ig/thumbs/` is flat.

### 2. Probe media metadata locally
Run `ffprobe` over every local livestream file and save raw results to a temporary JSON file (outside `src/`, e.g. in `/tmp/` or scratch):
- Exact `file_size` (bytes)
- `duration` (seconds, rounded/truncated to int)
- `resolution` (video stream height, e.g. `720`, `1080`)
- Video/audio codec names (to verify browser playback)

Doing this locally avoids probing 150 GB over HTTP later.

### 3. Generate and upload thumbnails to R2
Thumbnails are required so cards in `EpisodeCard.js` and `SidebarEpisodeCard.js` render properly.
- Generate one `.jpg` thumbnail per video with `ffmpeg` (grab a frame past intros/black screens, e.g. 10% into duration or a fixed offset like `00:05:00` clamped to video length, scaled to ~640px wide, `-q:v 3`).
- Spot-check a handful of generated `.jpg` files to make sure they are not solid black frames.
- Upload all `.jpg` files to the R2 `images` bucket under `ig/thumbs/<stem>.jpg` (via `rclone copy` if configured for R2, or `pnpm exec wrangler r2 object put images/ig/thumbs/<name>.jpg --file ... --remote`).
- Verify a few uploaded thumbnails load over `https://cdn.rtarchive.xyz/ig/thumbs/<name>.jpg`.

### 4. Upload video files to Archive.org
Upload into the existing `inside-gaming-archive` item under the `livestreams/` subfolder so URLs match `constructVideoUrl("livestreams", fileName)`:

```bash
ia upload inside-gaming-archive <local_dir> \
  --remote-name=livestreams \
  --checksum \
  --retries=10 \
  --no-derive
```

Notes:
- Verify the exact `--remote-name` behavior with **one small test file** first so files land at `inside-gaming-archive/livestreams/<file_name>` and not nested twice or at the item root.
- `--no-derive` skips Archive.org's slow server-side re-encoding queue for ~150 GB of already-playable MP4s (omit only if you specifically want Archive.org derivatives).
- `--checksum` makes the upload resumable if interrupted across restarts.

### 5. Fetch live file list from Archive.org & build metadata
After upload completes:
- Fetch `https://archive.org/metadata/inside-gaming-archive` (or `ia list inside-gaming-archive --glob="livestreams/*"`) to confirm every uploaded filename and exact remote path.
- Parse filenames into usable metadata:
  - Clean `title` (strip leading numbers, junk tokens, file extensions, underscores; inspect patterns first and review the parsed table with Fahim before finalizing).
  - Extract `air_date` (`YYYY-MM-DD`) wherever a date appears in the filename; fall back to `"N/A"`.
  - Sort episodes in a sensible order (chronological where dated, otherwise filename/part order) and assign sequential `episode` numbers (`1..N`).
  - Merge in `duration`, `resolution`, and `file_size` from Step 2.
  - Generate unique 6-character alphanumeric `id`s (checked against all 538 existing IDs).

### 6. Wire into the Inside Gaming section
- Append the new `[{ show_name: "livestreams", show_slug: "livestreams", episodes: [...] }]` block to `src/app/inside-gaming/data/compressed_master.json`.
- Add `{ show_slug: "livestreams", show_name: "Livestreams" }` to `showData` in `src/app/inside-gaming/data/utils.js`.
- If any filenames needed special URL encoding or non-`.mp4` handling, update `src/app/inside-gaming/utils/episodeUtils.js`, `EpisodeCard.js`, and `SidebarEpisodeCard.js` accordingly.
- Check whether `WhatIsThis.js` copy or `ShowPage` grid/stagger animation (with 100–150 cards, `delay: index * 0.05` in `src/app/inside-gaming/show/[show_slug]/page.js` would take 5–7.5 seconds for the last cards to fade in — cap or remove the per-card delay if needed).

### 7. Verify & ship
- Run `pnpm test` and `pnpm build`.
- Start `pnpm dev` and test in a browser:
  - `/inside-gaming` shows the new Livestreams section with working thumbnails.
  - `/inside-gaming/show/livestreams` renders all episodes cleanly with thumbnails and durations.
  - `/inside-gaming/watch/<id>` plays a livestream directly from `archive.org/download/inside-gaming-archive/livestreams/...` and sidebar switching works.
- Update `docs/handoff.md`.
- Ask before committing or pushing (use a branch, never commit directly on `main`).
