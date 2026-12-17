import { Hono } from "hono";
import { buildAutocompleteMatch, buildSearchMatch } from "./fts.js";

const IMMUTABLE_HEADERS = {
	"Cache-Control": "public, s-maxage=31536000",
	"CDN-Cache-Control": "public, s-maxage=31536000",
};

const SEARCH_CACHE_HEADERS = {
	"Cache-Control": "public, s-maxage=86400",
	"CDN-Cache-Control": "public, s-maxage=86400",
};

// Matches src/data/utils/utils.js extractEpisodeInfoFromIAItemName
function parseIaEpisodeId(str) {
	const match = String(str).trim().match(/^(?:roosterteeth-)?(\d+)(-bonus)?$/);
	if (!match) return { numericValue: null, hasBonus: false };
	return {
		numericValue: parseInt(match[1], 10),
		hasBonus: match[2] !== undefined,
	};
}

// Small, immutable lookup maps cached in isolate memory per Worker lifetime
const mapCache = new Map();

async function getR2Json(bucket, key) {
	const obj = await bucket.get(key);
	if (!obj) return null;
	return obj.json();
}

async function getCachedMap(bucket, key) {
	if (mapCache.has(key)) return mapCache.get(key);
	const data = await getR2Json(bucket, key);
	if (data) mapCache.set(key, data);
	return data;
}

function getDbSession(db) {
	return typeof db?.withSession === "function"
		? db.withSession("first-unconstrained")
		: db;
}

async function fetchEpisodesByUuids(db, uuids) {
	const clean = [...new Set(uuids.map((u) => u.trim()).filter(Boolean))].slice(
		0,
		100,
	);
	if (clean.length === 0) return [];
	const session = getDbSession(db);
	const placeholders = clean.map(() => "?").join(",");
	const { results } = await session
		.prepare(`SELECT uuid, doc_json FROM episodes WHERE uuid IN (${placeholders})`)
		.bind(...clean)
		.all();
	return (results || []).map((r) => JSON.parse(r.doc_json));
}

function parsePositiveInt(raw, fallback, max) {
	const n = Number.parseInt(raw ?? "", 10);
	if (!Number.isFinite(n) || n <= 0) return fallback;
	return Math.min(n, max);
}

export const ARCHIVE_API_PATHS = new Set([
	"/api/v1/show",
	"/api/v1/episodes",
	"/api/v1/season",
	"/api/v1/episode",
	"/api/v1/recommendation",
	"/api/v1/search",
	"/api/v1/autocomplete",
	"/api/v1/random",
	"/api/v1/comments",
	"/api/v1/threads",
]);

export function isArchiveApiRequest(request) {
	if (request.method !== "GET") return false;
	const url = new URL(request.url);
	const { pathname } = url;
	if (pathname === "/api/v1/threads") {
		// Only intercept /threads when video_id is provided; legacy callers without
		// video_id fall through to Postgres.
		return url.searchParams.has("video_id");
	}
	if (ARCHIVE_API_PATHS.has(pathname)) return true;
	if (/^\/api\/v1\/episode\/[^/]+$/.test(pathname)) return true;
	return false;
}

export function createArchiveApi() {
	const app = new Hono();

	// GET /api/v1/show?show_id=... | ?show_slug=...
	app.get("/api/v1/show", async (c) => {
		const showId = c.req.query("show_id");
		const showSlug = c.req.query("show_slug");
		const provided = [showId, showSlug].filter(Boolean);

		if (provided.length === 0) {
			return c.json(
				{ error: "Bad request: Must provide one of show_id or show_slug" },
				400,
			);
		}
		if (provided.length > 1) {
			return c.json(
				{ error: "Bad request: Only one of show_id or show_slug should be provided" },
				400,
			);
		}

		const bucket = c.env.ARCHIVE_DATA;
		let slug = showSlug;
		if (showId) {
			const uuidMap = await getCachedMap(bucket, "data/v1/show-uuid-to-slug.json");
			slug = uuidMap?.[showId];
			if (!slug) {
				return c.json({ documents: [] }, 200, IMMUTABLE_HEADERS);
			}
		}

		const bundle = await getR2Json(bucket, `data/v1/shows/${slug}.json`);
		return c.json(
			{ documents: bundle?.show ? [bundle.show] : [] },
			200,
			IMMUTABLE_HEADERS,
		);
	});

	// GET /api/v1/episodes?season_id= | ?show_id= | ?season_slug= | ?show_slug=
	app.get("/api/v1/episodes", async (c) => {
		const seasonId = c.req.query("season_id");
		const showId = c.req.query("show_id");
		const seasonSlug = c.req.query("season_slug");
		const showSlug = c.req.query("show_slug");
		const provided = [seasonId, showId, seasonSlug, showSlug].filter(Boolean);

		if (provided.length === 0) {
			return c.text(
				"Bad request: Must provide one of season_id, show_id, season_slug, or show_slug",
				400,
			);
		}
		if (provided.length > 1) {
			return c.text(
				"Bad request: Only one of season_id, show_id, season_slug, or show_slug should be provided",
				400,
			);
		}

		const bucket = c.env.ARCHIVE_DATA;
		let key = null;

		if (seasonId) {
			key = `data/v1/seasons/${seasonId}.full.json`;
		} else if (seasonSlug) {
			const map = await getCachedMap(bucket, "data/v1/season-slug-to-uuid.json");
			const resolvedUuid = map?.[seasonSlug];
			if (resolvedUuid) key = `data/v1/seasons/${resolvedUuid}.full.json`;
		} else if (showId) {
			key = `data/v1/shows-episodes/${showId}.full.json`;
		} else if (showSlug) {
			const bundle = await getR2Json(bucket, `data/v1/shows/${showSlug}.json`);
			if (bundle?.show?.uuid) {
				key = `data/v1/shows-episodes/${bundle.show.uuid}.full.json`;
			}
		}

		if (!key) {
			return c.json({ documents: [] }, 200, IMMUTABLE_HEADERS);
		}

		const obj = await bucket.get(key);
		if (!obj) {
			return c.json({ documents: [] }, 200, IMMUTABLE_HEADERS);
		}
		return new Response(obj.body, {
			status: 200,
			headers: {
				"Content-Type": "application/json; charset=utf-8",
				...IMMUTABLE_HEADERS,
			},
		});
	});

	// GET /api/v1/season?uuid=... | ?slug=...
	app.get("/api/v1/season", async (c) => {
		const uuid = c.req.query("uuid");
		const slug = c.req.query("slug");

		if (!uuid && !slug) {
			return c.json({ error: "must send only one param: uuid/slug" }, 400);
		}

		const bucket = c.env.ARCHIVE_DATA;
		let seasonUuid = uuid;
		if (!seasonUuid && slug) {
			const map = await getCachedMap(bucket, "data/v1/season-slug-to-uuid.json");
			seasonUuid = map?.[slug];
		}
		if (!seasonUuid) {
			return c.json({ documents: [] }, 200, IMMUTABLE_HEADERS);
		}

		const obj = await bucket.get(`data/v1/seasons/${seasonUuid}.full.json`);
		if (!obj) {
			return c.json({ documents: [] }, 200, IMMUTABLE_HEADERS);
		}
		return new Response(obj.body, {
			status: 200,
			headers: {
				"Content-Type": "application/json; charset=utf-8",
				...IMMUTABLE_HEADERS,
			},
		});
	});

	// GET /api/v1/episode?uuid=... | ?id=... | ?slug=...
	app.get("/api/v1/episode", async (c) => {
		const uuid = c.req.query("uuid");
		const id = c.req.query("id");
		const slug = c.req.query("slug");

		if (!uuid && !id && !slug) {
			return c.json({ error: "must send only one param: uuid/id/slug" }, 400);
		}

		if (uuid) {
			const docs = await fetchEpisodesByUuids(c.env.DB, uuid.split(","));
			return c.json({ documents: docs }, 200, IMMUTABLE_HEADERS);
		}

		if (id) {
			const parsed = parseIaEpisodeId(id);
			if (!parsed.numericValue) {
				return c.json({ error: "something wrong with param: id" }, 400);
			}
			const rtId = parsed.hasBonus
				? `${parsed.numericValue}-bonus`
				: String(parsed.numericValue);
			const session = getDbSession(c.env.DB);
			const row = await session
				.prepare("SELECT doc_json FROM episodes WHERE rt_id = ? LIMIT 1")
				.bind(rtId)
				.first();
			return c.json(
				{ documents: row ? [JSON.parse(row.doc_json)] : [] },
				200,
				IMMUTABLE_HEADERS,
			);
		}

		// ?slug= -> served straight from R2 (0 D1 reads)
		const epBundle = await getR2Json(
			c.env.ARCHIVE_DATA,
			`data/v1/episodes/${slug}.json`,
		);
		return c.json(
			{ documents: epBundle?.document ? [epBundle.document] : [] },
			200,
			IMMUTABLE_HEADERS,
		);
	});

	// GET /api/v1/episode/:uuid (CSV batch UUID lookup)
	app.get("/api/v1/episode/:uuid", async (c) => {
		const rawUuid = c.req.param("uuid");
		const docs = await fetchEpisodesByUuids(c.env.DB, rawUuid.split(","));
		if (docs.length === 0) {
			return c.json({ error: "No documents found", documents: [] }, 404);
		}
		return c.json({ documents: docs }, 200, IMMUTABLE_HEADERS);
	});

	// GET /api/v1/recommendation?uuid=...&limit=10
	app.get("/api/v1/recommendation", async (c) => {
		const requestUuid = c.req.query("uuid");
		const limitParam = c.req.query("limit");

		if (typeof requestUuid !== "string" || requestUuid.trim() === "") {
			return c.json({ error: "Bad request", details: "Invalid UUID" }, 400);
		}

		let sanitizedLimit = 10;
		if (limitParam !== undefined) {
			const parsedLimit = Number(limitParam);
			if (!Number.isNaN(parsedLimit) && parsedLimit > 0 && parsedLimit <= 20) {
				sanitizedLimit = Math.floor(parsedLimit);
			} else {
				return c.json({ error: "Bad request", details: "Invalid limit" }, 400);
			}
		}

		const session = getDbSession(c.env.DB);
		const epRow = await session
			.prepare("SELECT slug FROM episodes WHERE uuid = ? LIMIT 1")
			.bind(requestUuid.trim())
			.first();

		if (!epRow?.slug) {
			return c.json(
				{ error: "Not found", details: "No similar episodes found" },
				404,
			);
		}

		const epBundle = await getR2Json(
			c.env.ARCHIVE_DATA,
			`data/v1/episodes/${epRow.slug}.json`,
		);
		const relatedIds = (epBundle?.related || [])
			.slice(0, sanitizedLimit)
			.map((r) => r.uuid)
			.filter(Boolean);

		if (relatedIds.length === 0) {
			return c.json(
				{ error: "Not found", details: "No similar episodes found" },
				404,
			);
		}

		// Fetch full Mongo-shaped docs from D1 and preserve exact cosine similarity order
		const docs = await fetchEpisodesByUuids(c.env.DB, relatedIds);
		const byUuid = new Map(docs.map((d) => [d.uuid, d]));
		const ordered = relatedIds.map((u) => byUuid.get(u)).filter(Boolean);

		if (ordered.length === 0) {
			return c.json(
				{ error: "Not found", details: "No matching episodes found" },
				404,
			);
		}

		return c.json({ documents: ordered }, 200, IMMUTABLE_HEADERS);
	});

	// GET /api/v1/search?q=...&channel_key=...&limit=...
	app.get("/api/v1/search", async (c) => {
		const q = c.req.query("q");
		const channelKey = c.req.query("channel_key");
		const limitParam = c.req.query("limit");

		if (!q || !channelKey || !limitParam) {
			return c.json(
				{
					error: "Bad request",
					details:
						"Missing required parameters: q, channel_key, and limit are required",
				},
				400,
			);
		}

		const limit = parsePositiveInt(limitParam, 10, 50);
		const matchExpr = buildSearchMatch(q, "OR");
		if (!matchExpr) {
			return c.json({ documents: [] }, 200, SEARCH_CACHE_HEADERS);
		}

		const session = getDbSession(c.env.DB);
		const hasChannelFilter = channelKey !== "all" && channelKey !== "all-channels";

		const stmt = hasChannelFilter
			? session
					.prepare(
						`SELECT e.doc_json
						 FROM episodes_fts f
						 JOIN episodes e ON e.rowid = f.rowid
						 WHERE episodes_fts MATCH ? AND e.channel_slug = ?
						 ORDER BY bm25(episodes_fts)
						 LIMIT ?`,
					)
					.bind(matchExpr, channelKey, limit)
			: session
					.prepare(
						`SELECT e.doc_json
						 FROM episodes_fts f
						 JOIN episodes e ON e.rowid = f.rowid
						 WHERE episodes_fts MATCH ?
						 ORDER BY bm25(episodes_fts)
						 LIMIT ?`,
					)
					.bind(matchExpr, limit);

		const { results } = await stmt.all();
		const documents = (results || []).map((r) => JSON.parse(r.doc_json));
		return c.json({ documents }, 200, SEARCH_CACHE_HEADERS);
	});

	// GET /api/v1/autocomplete?q=...&limit=...
	app.get("/api/v1/autocomplete", async (c) => {
		const q = c.req.query("q");
		const limitParam = c.req.query("limit");

		if (!q || !limitParam) {
			return c.json(
				{
					error: "Bad request",
					details: "Missing required parameters: q and limit are required",
				},
				400,
			);
		}

		const limit = parsePositiveInt(limitParam, 5, 20);
		const matchExpr = buildAutocompleteMatch(q, 2);
		if (!matchExpr) {
			return c.json({ documents: [] }, 200, SEARCH_CACHE_HEADERS);
		}

		const session = getDbSession(c.env.DB);
		const { results } = await session
			.prepare(
				`SELECT DISTINCT e.title
				 FROM episodes_fts f
				 JOIN episodes e ON e.rowid = f.rowid
				 WHERE episodes_fts MATCH ?
				 ORDER BY bm25(episodes_fts)
				 LIMIT ?`,
			)
			.bind(matchExpr, limit)
			.all();

		const documents = (results || []).map((r) => ({
			attributes: { title: r.title },
		}));
		return c.json({ documents }, 200, SEARCH_CACHE_HEADERS);
	});

	// GET /api/v1/random?channel_id=... (also accepts ?channel= for compatibility)
	app.get("/api/v1/random", async (c) => {
		const channelId = c.req.query("channel_id") || c.req.query("channel");
		if (!channelId) {
			return c.json(
				{
					error: "Bad request",
					details: "Missing required parameter: channel_id",
				},
				400,
			);
		}

		const channelData = await getCachedMap(
			c.env.ARCHIVE_DATA,
			`data/v1/random/${channelId}.json`,
		);
		const pool = channelData?.documents || [];
		if (pool.length === 0) {
			return c.json({ documents: [] }, 200, { "Cache-Control": "no-store" });
		}

		// Pick up to 10 unique random items (Fisher-Yates partial shuffle, O(10))
		const count = Math.min(10, pool.length);
		const chosenUuids = [];
		const picked = new Set();
		while (chosenUuids.length < count) {
			const idx = Math.floor(Math.random() * pool.length);
			if (!picked.has(idx)) {
				picked.add(idx);
				chosenUuids.push(pool[idx].uuid);
			}
		}

		// Only 10 rows read from D1 (instead of scanning 11.7K rows with ORDER BY RANDOM())
		const documents = await fetchEpisodesByUuids(c.env.DB, chosenUuids);
		return c.json({ documents }, 200, { "Cache-Control": "no-store" });
	});

	// GET /api/v1/comments?video_id=...&page=1&limit=50
	app.get("/api/v1/comments", async (c) => {
		const videoId = c.req.query("video_id");
		const page = parsePositiveInt(c.req.query("page"), 1, 100);
		const limit = parsePositiveInt(c.req.query("limit"), 50, 100);

		if (!videoId) {
			return c.json({ message: "video_id parameter is required" }, 400);
		}

		const data = await getR2Json(
			c.env.ARCHIVE_DATA,
			`data/v1/comments/${videoId}.json`,
		);
		const allComments = data?.comments || [];
		const totalComments = allComments.length;
		const offset = (page - 1) * limit;
		const slice = allComments.slice(offset, offset + limit);

		return c.json(
			{
				comments: slice,
				metadata: {
					total_comments: String(totalComments),
					page,
					limit,
					total_pages: Math.ceil(totalComments / limit),
					current_time: new Date().toISOString(),
				},
			},
			200,
			IMMUTABLE_HEADERS,
		);
	});

	// GET /api/v1/threads?parent_id=...&video_id=...&page=1&limit=50
	app.get("/api/v1/threads", async (c) => {
		const parentId = c.req.query("parent_id");
		const videoId = c.req.query("video_id");
		const page = parsePositiveInt(c.req.query("page"), 1, 100);
		const limit = parsePositiveInt(c.req.query("limit"), 50, 100);

		if (!parentId || !videoId) {
			return c.json(
				{ message: "parent_id and video_id parameters are required" },
				400,
			);
		}

		const data = await getR2Json(
			c.env.ARCHIVE_DATA,
			`data/v1/comments/${videoId}.json`,
		);
		const parent = (data?.comments || []).find(
			(item) => item.comment_id === parentId,
		);
		const allReplies = parent?.replies || [];
		const offset = (page - 1) * limit;
		const slice = allReplies.slice(offset, offset + limit);

		if (slice.length === 0) {
			return c.json({ message: "No replies found for this comment" }, 404);
		}

		return c.json(
			{
				replies: slice,
				metadata: {
					total_replies: String(allReplies.length),
					page,
					limit,
					total_pages: Math.ceil(allReplies.length / limit),
					current_time: new Date().toISOString(),
				},
			},
			200,
			IMMUTABLE_HEADERS,
		);
	});

	app.onError((err, c) => {
		console.error("Archive API error:", err);
		return c.json(
			{ error: "Internal server error", details: err.message },
			500,
		);
	});

	return app;
}
