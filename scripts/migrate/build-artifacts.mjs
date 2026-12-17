import fs from "node:fs";
import path from "node:path";
import { ensureDir, RAW_DIR, R2_V1_DIR, D1_DIR } from "./env.mjs";

const shows = JSON.parse(
	fs.readFileSync(path.join(RAW_DIR, "mongo-shows.json"), "utf8"),
);
const episodes = JSON.parse(
	fs.readFileSync(path.join(RAW_DIR, "mongo-episodes.json"), "utf8"),
);
const mongoSeasons = JSON.parse(
	fs.readFileSync(path.join(RAW_DIR, "mongo-seasons.json"), "utf8"),
);
const mongoSeasonsOld = JSON.parse(
	fs.readFileSync(path.join(RAW_DIR, "mongo-seasons_old.json"), "utf8"),
);
const recommendations = JSON.parse(
	fs.readFileSync(path.join(RAW_DIR, "recommendations-top20.json"), "utf8"),
);

console.log(
	`Loaded ${shows.length} shows, ${episodes.length} episodes, ${Object.keys(recommendations).length} recommendation lists.`,
);

// Index episodes by uuid, slug, season_id, season_slug, show_id, channel_id
const epByUuid = new Map();
const bySeasonId = new Map();
const bySeasonSlug = new Map();
const byShowId = new Map();
const byChannelId = new Map();

for (const ep of episodes) {
	epByUuid.set(ep.uuid, ep);
	const a = ep.attributes || {};
	if (a.season_id) {
		if (!bySeasonId.has(a.season_id)) bySeasonId.set(a.season_id, []);
		bySeasonId.get(a.season_id).push(ep);
	}
	if (a.season_slug) {
		if (!bySeasonSlug.has(a.season_slug)) bySeasonSlug.set(a.season_slug, []);
		bySeasonSlug.get(a.season_slug).push(ep);
	}
	if (a.show_id) {
		if (!byShowId.has(a.show_id)) byShowId.set(a.show_id, []);
		byShowId.get(a.show_id).push(ep);
	}
	if (a.channel_id) {
		if (!byChannelId.has(a.channel_id)) byChannelId.set(a.channel_id, []);
		byChannelId.get(a.channel_id).push(ep);
	}
}

const sortDescByAirDate = (list) =>
	list.sort((a, b) => {
		const da = a.attributes?.original_air_date || "";
		const db = b.attributes?.original_air_date || "";
		return db.localeCompare(da);
	});

for (const list of bySeasonId.values()) sortDescByAirDate(list);
for (const list of bySeasonSlug.values()) sortDescByAirDate(list);
for (const list of byShowId.values()) sortDescByAirDate(list);

// Compact related-card shape (exact fields used by RelatedVideos.js, keeps episode JSON ~3x smaller)
function toRelatedCard(ep) {
	const a = ep.attributes || {};
	return {
		id: ep.id,
		type: ep.type,
		uuid: ep.uuid,
		attributes: {
			title: a.title,
			slug: a.slug,
			length: a.length,
			original_air_date: a.original_air_date,
			channel_title: a.channel_title,
			is_sponsors_only: a.is_sponsors_only,
		},
	};
}

// Slim episode shape (used for browsing cards and watch sidebar)
// Preserves nested Mongo shape so existing UI components read it unchanged, omitting heavy archive.files.
function toSlimEpisode(ep) {
	const a = ep.attributes || {};
	return {
		id: ep.id,
		type: ep.type,
		uuid: ep.uuid,
		attributes: {
			title: a.title,
			slug: a.slug,
			number: a.number,
			length: a.length,
			original_air_date: a.original_air_date,
			channel_id: a.channel_id,
			channel_slug: a.channel_slug,
			channel_title: a.channel_title,
			season_id: a.season_id,
			season_slug: a.season_slug,
			season_number: a.season_number,
			season_title: a.season_title,
			show_id: a.show_id,
			show_slug: a.show_slug,
			show_title: a.show_title,
			is_sponsors_only: a.is_sponsors_only,
			comments: a.comments,
		},
		archive: ep.archive
			? {
					id: ep.archive.id,
					status: ep.archive.status,
					has_subtitle: ep.archive.has_subtitle,
				}
			: null,
	};
}

// Reconcile seasons across: public/shows/ -> mongoSeasons -> mongoSeasonsOld -> derived from episodes
const seasonByUuid = new Map();

// 1. Seed from Mongo seasons_old, then overwrite with mongoSeasons, then enrich from public/shows/
for (const s of [...mongoSeasonsOld, ...mongoSeasons]) {
	if (s?.uuid) seasonByUuid.set(s.uuid, s);
}
const publicShowsDir = path.resolve("public/shows");
if (fs.existsSync(publicShowsDir)) {
	for (const showDir of fs.readdirSync(publicShowsDir)) {
		const filePath = path.join(
			publicShowsDir,
			showDir,
			`seasons_data_${showDir}.json`,
		);
		if (!fs.existsSync(filePath)) continue;
		const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
		for (const s of parsed.data || []) {
			if (s?.uuid && !seasonByUuid.has(s.uuid)) {
				seasonByUuid.set(s.uuid, s);
			} else if (s?.uuid) {
				// Prefer public/shows metadata if Mongo season is sparser
				const existing = seasonByUuid.get(s.uuid);
				seasonByUuid.set(s.uuid, {
					...s,
					...existing,
					attributes: { ...(s.attributes || {}), ...(existing.attributes || {}) },
				});
			}
		}
	}
}

// 2. Derive any remaining seasons seen in episodes that weren't in season metadata
let derivedSeasons = 0;
for (const [seasonUuid, eps] of bySeasonId.entries()) {
	if (!seasonByUuid.has(seasonUuid)) {
		const sample = eps[0].attributes || {};
		seasonByUuid.set(seasonUuid, {
			id: sample.season_number || 0,
			uuid: seasonUuid,
			type: "season",
			attributes: {
				title: sample.season_title || `Season ${sample.season_number ?? ""}`.trim(),
				description: "",
				slug: sample.season_slug || seasonUuid,
				number: sample.season_number ?? 0,
				show_id: sample.show_id,
				show_slug: sample.show_slug,
				episode_count: eps.length,
				published_at: eps[eps.length - 1]?.attributes?.original_air_date || null,
			},
		});
		derivedSeasons++;
	}
}
console.log(
	`Reconciled ${seasonByUuid.size} seasons (${derivedSeasons} derived from episodes).`,
);

// Group seasons by show_id and update episode_count to match actual Mongo episodes
const seasonsByShowId = new Map();
for (const s of seasonByUuid.values()) {
	const showId = s.attributes?.show_id;
	if (!showId) continue;
	const actualEps = bySeasonId.get(s.uuid);
	// Keep all known seasons for a show (preserve original ordering by number ASC, matching public/shows)
	const updated = {
		...s,
		attributes: {
			...(s.attributes || {}),
			episode_count: actualEps ? actualEps.length : s.attributes?.episode_count ?? 0,
		},
	};
	if (!seasonsByShowId.has(showId)) seasonsByShowId.set(showId, []);
	seasonsByShowId.get(showId).push(updated);
}
for (const list of seasonsByShowId.values()) {
	// Match existing public/shows order: newest/highest season number first or published_at DESC?
	// Let's check existing public/shows order: ShowPageClientSide does [...initialShowData.data].reverse() and picks data[0] as initialSeason!
	// Wait: in public/shows, data[0] is the LATEST (highest number) season, so reversing puts Season 1 at top of dropdown and latest at bottom, while default selected is data[0] (latest).
	list.sort((a, b) => (b.attributes?.number ?? 0) - (a.attributes?.number ?? 0));
}

// ============================================================
// BUILD R2 /data/v1 ARTIFACTS
// ============================================================
// Clean old duplicate directories if present from earlier runs
for (const oldDir of ["shows-by-uuid", "seasons-by-slug"]) {
	fs.rmSync(path.join(R2_V1_DIR, oldDir), { recursive: true, force: true });
}

const dirs = {
	shows: ensureDir(path.join(R2_V1_DIR, "shows")),
	showsEpisodes: ensureDir(path.join(R2_V1_DIR, "shows-episodes")),
	seasons: ensureDir(path.join(R2_V1_DIR, "seasons")),
	episodes: ensureDir(path.join(R2_V1_DIR, "episodes")),
	random: ensureDir(path.join(R2_V1_DIR, "random")),
};

const stats = {
	files: 0,
	bytes: 0,
	byGroup: {},
};

function writeJson(group, filePath, obj) {
	const str = JSON.stringify(obj);
	fs.writeFileSync(filePath, str);
	const bytes = Buffer.byteLength(str);
	stats.files++;
	stats.bytes += bytes;
	stats.byGroup[group] ??= { files: 0, bytes: 0 };
	stats.byGroup[group].files++;
	stats.byGroup[group].bytes += bytes;
}

// 1. master.json + tiny lookup maps (avoid duplicating 1,700+ files)
writeJson("master", path.join(R2_V1_DIR, "master.json"), { data: shows });

const showUuidToSlug = {};
for (const show of shows) {
	showUuidToSlug[show.uuid] = show.attributes.slug;
}
writeJson(
	"maps",
	path.join(R2_V1_DIR, "show-uuid-to-slug.json"),
	showUuidToSlug,
);

const seasonSlugToUuid = {};
for (const [seasonSlug, eps] of bySeasonSlug.entries()) {
	const uuid = eps[0]?.attributes?.season_id;
	if (uuid) seasonSlugToUuid[seasonSlug] = uuid;
}
writeJson(
	"maps",
	path.join(R2_V1_DIR, "season-slug-to-uuid.json"),
	seasonSlugToUuid,
);

// 2. shows/{slug}.json and shows-episodes/{uuid}.full.json
for (const show of shows) {
	const showSeasons = seasonsByShowId.get(show.uuid) || [];
	const showBundle = {
		show,
		seasons: showSeasons,
	};
	writeJson("shows", path.join(dirs.shows, `${show.attributes.slug}.json`), showBundle);
	const showEps = byShowId.get(show.uuid) || [];
	writeJson(
		"shows-episodes",
		path.join(dirs.showsEpisodes, `${show.uuid}.full.json`),
		{ documents: showEps },
	);
}

// 3. seasons/{uuid}.slim.json and seasons/{uuid}.full.json
for (const [seasonUuid, eps] of bySeasonId.entries()) {
	writeJson(
		"seasons-slim",
		path.join(dirs.seasons, `${seasonUuid}.slim.json`),
		{ documents: eps.map(toSlimEpisode) },
	);
	writeJson(
		"seasons-full",
		path.join(dirs.seasons, `${seasonUuid}.full.json`),
		{ documents: eps },
	);
}

// 4. episodes/{slug}.json (full verbatim Mongo doc + ordered top-15 compact related cards!)
let episodesWithRecs = 0;
for (const ep of episodes) {
	const similarUuids = recommendations[ep.uuid] || [];
	const related = [];
	for (const simUuid of similarUuids) {
		if (simUuid === ep.uuid) continue;
		const simEp = epByUuid.get(simUuid);
		if (simEp) related.push(toRelatedCard(simEp));
		if (related.length >= 15) break;
	}
	if (related.length > 0) episodesWithRecs++;

	writeJson(
		"episodes",
		path.join(dirs.episodes, `${ep.attributes.slug}.json`),
		{
			document: ep,
			related,
		},
	);
}

// 5. random/{channel_id}.json (compact array per channel)
for (const [channelId, eps] of byChannelId.entries()) {
	const compact = eps.map((ep) => ({
		id: ep.id,
		uuid: ep.uuid,
		type: ep.type,
		attributes: {
			title: ep.attributes.title,
			slug: ep.attributes.slug,
		},
	}));
	writeJson(
		"random",
		path.join(dirs.random, `${channelId}.json`),
		{ documents: compact },
	);
}

// ============================================================
// BUILD D1 SCHEMA & CHUNKED RESUMABLE SQL SEED FILES
// ============================================================
ensureDir(D1_DIR);
const chunksDir = ensureDir(path.join(D1_DIR, "chunks"));
for (const f of fs.readdirSync(chunksDir)) {
	fs.unlinkSync(path.join(chunksDir, f));
}

const schemaSql = `-- RTArchive lean D1 catalog schema (rtarchive-catalog)
-- Minimal indexes: 3 writes/row (rowid PK + uuid UNIQUE + rt_id UNIQUE)
-- Verified 91.4 MB total on SQLite including FTS5 (prefix='2 3')

CREATE TABLE IF NOT EXISTS episodes (
    rowid INTEGER PRIMARY KEY,
    uuid TEXT NOT NULL UNIQUE,
    rt_id TEXT NOT NULL UNIQUE,
    type TEXT NOT NULL,
    slug TEXT NOT NULL,
    title TEXT NOT NULL,
    channel_slug TEXT,
    doc_json TEXT NOT NULL
);

CREATE VIRTUAL TABLE IF NOT EXISTS episodes_fts USING fts5(
    title,
    content='episodes',
    content_rowid='rowid',
    tokenize='unicode61 remove_diacritics 2',
    prefix='2 3'
);
`;

fs.writeFileSync(path.join(D1_DIR, "schema.sql"), schemaSql);

function sqlEscape(val) {
	if (val === null || val === undefined) return "NULL";
	return `'${String(val).replaceAll("'", "''")}'`;
}

// Chunk size: 2000 rows per SQL file (~6,000 D1 row writes per chunk with 2 UNIQUE indexes).
// 22 chunks total (~128K writes): Day 1 seeds ~14 chunks (~84K writes), Day 2 finishes 8 chunks + FTS5 (~91K writes).
const ROWS_PER_CHUNK = 2000;
let chunkNum = 0;

for (let i = 0; i < episodes.length; i += ROWS_PER_CHUNK) {
	chunkNum++;
	const slice = episodes.slice(i, i + ROWS_PER_CHUNK);
	const lines = [];
	for (const ep of slice) {
		lines.push(
			`INSERT OR IGNORE INTO episodes (uuid, rt_id, type, slug, title, channel_slug, doc_json) VALUES (${sqlEscape(ep.uuid)}, ${sqlEscape(String(ep.id))}, ${sqlEscape(ep.type)}, ${sqlEscape(ep.attributes.slug)}, ${sqlEscape(ep.attributes.title)}, ${sqlEscape(ep.attributes.channel_slug)}, ${sqlEscape(JSON.stringify(ep))});`,
		);
	}
	const chunkFile = path.join(
		chunksDir,
		`episodes-${String(chunkNum).padStart(3, "0")}.sql`,
	);
	fs.writeFileSync(chunkFile, lines.join("\n") + "\n");
}

// FTS5 population SQL (run after episodes chunks finish)
const ftsRebuildSql = `INSERT INTO episodes_fts(episodes_fts) VALUES('rebuild');\n`;
fs.writeFileSync(path.join(D1_DIR, "fts-rebuild.sql"), ftsRebuildSql);

// Summary report
const groupReport = Object.fromEntries(
	Object.entries(stats.byGroup).map(([k, v]) => [
		k,
		{ files: v.files, MB: Number((v.bytes / (1024 * 1024)).toFixed(2)) },
	]),
);

const buildSummary = {
	episodesCount: episodes.length,
	episodesWithRecs,
	showsCount: shows.length,
	reconciledSeasonsCount: seasonByUuid.size,
	derivedSeasonsCount: derivedSeasons,
	r2FilesWithoutComments: stats.files,
	r2MBWithoutComments: Number((stats.bytes / (1024 * 1024)).toFixed(2)),
	byGroup: groupReport,
	d1Chunks: chunkNum,
	rowsPerChunk: ROWS_PER_CHUNK,
	builtAt: new Date().toISOString(),
};

fs.writeFileSync(
	path.join(RAW_DIR, "build-artifacts-summary.json"),
	JSON.stringify(buildSummary, null, 2),
);

console.log("Build artifacts complete:");
console.log(JSON.stringify(buildSummary, null, 2));
