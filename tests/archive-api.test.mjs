import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { buildAutocompleteMatch, buildSearchMatch } from "../src/api/fts.js";
import { createArchiveApi, isArchiveApiRequest } from "../src/api/archiveApi.js";
import { registerUtilityRoutes } from "../src/api/loveApi.js";
import { sortSeasonsForDisplay } from "../src/lib/archiveCdn.js";

function createSqliteD1Shim(sqlite) {
	const makeSession = () => ({
		prepare(sql) {
			const stmt = sqlite.prepare(sql);
			let bound = [];
			return {
				bind(...args) {
					bound = args;
					return this;
				},
				async all() {
					return { results: stmt.all(...bound) };
				},
				async first() {
					return stmt.get(...bound) ?? null;
				},
			};
		},
	});
	return {
		...makeSession(),
		withSession() {
			return makeSession();
		},
	};
}

function createMemoryR2(files) {
	return {
		async get(key) {
			if (!(key in files)) return null;
			const bodyStr = JSON.stringify(files[key]);
			return {
				body: bodyStr,
				async json() {
					return JSON.parse(bodyStr);
				},
			};
		},
	};
}

function buildTestEnv() {
	const sqlite = new DatabaseSync(":memory:");
	sqlite.exec(`
		CREATE TABLE episodes (
			rowid INTEGER PRIMARY KEY,
			uuid TEXT NOT NULL UNIQUE,
			rt_id TEXT NOT NULL UNIQUE,
			type TEXT NOT NULL,
			slug TEXT NOT NULL,
			title TEXT NOT NULL,
			channel_slug TEXT,
			doc_json TEXT NOT NULL
		);
		CREATE VIRTUAL TABLE episodes_fts USING fts5(
			title,
			content='episodes',
			content_rowid='rowid',
			tokenize='unicode61 remove_diacritics 2',
			prefix='2 3'
		);
		CREATE TABLE video_likes (
			video_id TEXT PRIMARY KEY,
			likes INTEGER NOT NULL DEFAULT 0
		);
	`);

	const ep1 = {
		id: 52804,
		type: "episode",
		uuid: "ep-uuid-1",
		attributes: {
			title: "The British Jackal // Beard Faucet [202]",
			slug: "f-kface-season-6-ff202",
			channel_slug: "f-kface",
			channel_title: "F**kFace",
			season_id: "season-uuid-6",
			season_slug: "f-kface-season-6",
			show_id: "show-uuid-1",
			show_slug: "f-kface",
			comments: 2,
		},
		archive: { id: "roosterteeth-52804", files: [{ name: "video.mp4" }] },
	};

	const ep2 = {
		id: 52805,
		type: "episode",
		uuid: "ep-uuid-2",
		attributes: {
			title: "Minecraft Olympics",
			slug: "lets-play-minecraft-olympics",
			channel_slug: "achievement-hunter",
			channel_title: "Achievement Hunter",
			season_id: "season-uuid-mc",
			season_slug: "lets-play-mc",
			show_id: "show-uuid-2",
			show_slug: "lets-play",
			comments: 0,
		},
		archive: { id: "roosterteeth-52805", files: [] },
	};

	const bonus1 = {
		id: "1580-bonus",
		type: "bonus_feature",
		uuid: "bonus-uuid-1",
		attributes: {
			title: "Red Web Bonus Feature",
			slug: "red-web-bonus-1",
			channel_slug: "red-web",
			channel_title: "Red Web",
			season_id: "season-uuid-rw",
			season_slug: "red-web-s1",
			show_id: "show-uuid-3",
			show_slug: "red-web",
			parent_content_id: "show-uuid-3",
			comments: 0,
		},
		archive: { id: "roosterteeth-1580-bonus", files: [] },
	};

	const ins = sqlite.prepare(
		"INSERT INTO episodes (uuid, rt_id, type, slug, title, channel_slug, doc_json) VALUES (?, ?, ?, ?, ?, ?, ?)",
	);
	for (const ep of [ep1, ep2, bonus1]) {
		ins.run(
			ep.uuid,
			String(ep.id),
			ep.type,
			ep.attributes.slug,
			ep.attributes.title,
			ep.attributes.channel_slug,
			JSON.stringify(ep),
		);
	}
	sqlite.exec("INSERT INTO episodes_fts(episodes_fts) VALUES('rebuild')");

	const show1 = {
		id: 1,
		type: "show",
		uuid: "show-uuid-1",
		attributes: { title: "F**KFACE", slug: "f-kface" },
	};

	const r2 = createMemoryR2({
		"data/v1/show-uuid-to-slug.json": { "show-uuid-1": "f-kface" },
		"data/v1/season-slug-to-uuid.json": { "f-kface-season-6": "season-uuid-6" },
		"data/v1/shows/f-kface.json": { show: show1, seasons: [] },
		"data/v1/shows-episodes/show-uuid-1.full.json": { documents: [ep1] },
		"data/v1/seasons/season-uuid-6.full.json": { documents: [ep1] },
		"data/v1/episodes/f-kface-season-6-ff202.json": {
			document: ep1,
			related: [
				{ uuid: "bonus-uuid-1" },
				{ uuid: "ep-uuid-2" },
			],
		},
		"data/v1/random/channel-1.json": {
			documents: [{ uuid: "ep-uuid-1" }, { uuid: "ep-uuid-2" }],
		},
		"data/v1/comments/ep-uuid-1.json": {
			video_id: "ep-uuid-1",
			total_comments: 2,
			comments: [
				{
					comment_id: "c1",
					video_id: "ep-uuid-1",
					parent_id: null,
					comment: "First!",
					user_name: "alice",
					child_comments_count: 1,
					replies: [
						{
							comment_id: "r1",
							video_id: "ep-uuid-1",
							parent_id: "c1",
							comment: "Reply 1",
							user_name: "bob",
						},
					],
				},
				{
					comment_id: "c2",
					video_id: "ep-uuid-1",
					parent_id: null,
					comment: "Second!",
					user_name: "carol",
					child_comments_count: 0,
				},
			],
		},
	});

	return { DB: createSqliteD1Shim(sqlite), ARCHIVE_DATA: r2 };
}

test("FTS5 sanitizers safely quote operators and handle edge cases", () => {
	assert.equal(buildSearchMatch('NOT OR "red" -web*'), '"NOT" OR "OR" OR "red" OR "web"');
	assert.equal(buildSearchMatch("   --- ***  "), null);
	assert.equal(buildSearchMatch("f**kface"), '"f" OR "kface"');
	assert.equal(buildAutocompleteMatch("a"), null);
	assert.equal(buildAutocompleteMatch("re"), '"re"*');
	assert.equal(buildAutocompleteMatch("red we"), '"red" "we"*');
	assert.equal(buildAutocompleteMatch('NOT "red'), '"NOT" "red"*');
});

test("isArchiveApiRequest routes archive GETs and passes through non-archive or legacy threads", () => {
	assert.equal(isArchiveApiRequest(new Request("https://rtarchive.xyz/api/v1/episode?slug=abc")), true);
	assert.equal(isArchiveApiRequest(new Request("https://rtarchive.xyz/api/v1/episode/a,b")), true);
	assert.equal(isArchiveApiRequest(new Request("https://rtarchive.xyz/api/v1/comments?video_id=1")), true);
	assert.equal(isArchiveApiRequest(new Request("https://rtarchive.xyz/api/v1/threads?parent_id=1")), false);
	assert.equal(isArchiveApiRequest(new Request("https://rtarchive.xyz/api/v1/threads?parent_id=1&video_id=2")), true);
	assert.equal(isArchiveApiRequest(new Request("https://rtarchive.xyz/api/v1/new-comments?videoId=1")), false);
	assert.equal(isArchiveApiRequest(new Request("https://rtarchive.xyz/api/v1/like?user_id=1")), false);
	assert.equal(isArchiveApiRequest(new Request("https://rtarchive.xyz/api/v1/episode", { method: "POST" })), false);
});

test("Hono archive API serves shows, seasons, episodes (including -bonus), recs, search, autocomplete, random, comments", async () => {
	const app = createArchiveApi();
	const env = buildTestEnv();
	const req = (path) => app.fetch(new Request(`https://rtarchive.xyz${path}`), env);

	// Show by slug & uuid
	let res = await req("/api/v1/show?show_slug=f-kface");
	assert.equal(res.status, 200);
	assert.equal((await res.json()).documents[0].uuid, "show-uuid-1");

	res = await req("/api/v1/show?show_id=show-uuid-1");
	assert.equal(res.status, 200);
	assert.equal((await res.json()).documents[0].attributes.slug, "f-kface");

	// Episodes by season_id, season_slug, show_id
	for (const q of ["season_id=season-uuid-6", "season_slug=f-kface-season-6", "show_id=show-uuid-1"]) {
		res = await req(`/api/v1/episodes?${q}`);
		assert.equal(res.status, 200);
		assert.equal((await res.json()).documents[0].uuid, "ep-uuid-1");
	}

	// Episode by slug, uuid batch, numeric id, and -bonus id
	res = await req("/api/v1/episode?slug=f-kface-season-6-ff202");
	assert.equal((await res.json()).documents[0].id, 52804);

	res = await req("/api/v1/episode?id=roosterteeth-52804");
	assert.equal((await res.json()).documents[0].uuid, "ep-uuid-1");

	res = await req("/api/v1/episode?id=roosterteeth-1580-bonus");
	const bonusBody = await res.json();
	assert.equal(bonusBody.documents.length, 1);
	assert.equal(bonusBody.documents[0].id, "1580-bonus");
	assert.equal(bonusBody.documents[0].type, "bonus_feature");

	res = await req("/api/v1/episode/ep-uuid-1,ep-uuid-2");
	assert.equal(res.status, 200);
	assert.equal((await res.json()).documents.length, 2);

	res = await req("/api/v1/episode/does-not-exist");
	assert.equal(res.status, 404);

	// Recommendations preserve exact similarity order & return full docs
	res = await req("/api/v1/recommendation?uuid=ep-uuid-1&limit=2");
	assert.equal(res.status, 200);
	const recDocs = (await res.json()).documents;
	assert.deepEqual(
		recDocs.map((d) => d.uuid),
		["bonus-uuid-1", "ep-uuid-2"],
	);
	assert.ok("archive" in recDocs[0]);

	// Search with channel filter & adversarial FTS syntax
	res = await req("/api/v1/search?q=minecraft&channel_key=achievement-hunter&limit=5");
	assert.equal(res.status, 200);
	assert.equal((await res.json()).documents[0].uuid, "ep-uuid-2");

	res = await req(`/api/v1/search?q=${encodeURIComponent('NOT OR "minecraft"')}&channel_key=all&limit=5`);
	assert.equal(res.status, 200);
	assert.equal((await res.json()).documents[0].uuid, "ep-uuid-2");

	// Autocomplete prefix + min length
	res = await req("/api/v1/autocomplete?q=red%20we&limit=5");
	assert.equal(res.status, 200);
	assert.equal((await res.json()).documents[0].attributes.title, "Red Web Bonus Feature");

	res = await req("/api/v1/autocomplete?q=r&limit=5");
	assert.equal(res.status, 200);
	assert.deepEqual((await res.json()).documents, []);

	// Random returns unique docs & no-store
	res = await req("/api/v1/random?channel_id=channel-1");
	assert.equal(res.status, 200);
	assert.equal(res.headers.get("cache-control"), "no-store");
	assert.equal((await res.json()).documents.length, 2);

	// Comments pagination + embedded replies + graceful missing video
	res = await req("/api/v1/comments?video_id=ep-uuid-1&page=1&limit=1");
	assert.equal(res.status, 200);
	const commBody = await res.json();
	assert.equal(commBody.comments.length, 1);
	assert.equal(commBody.metadata.total_comments, "2");
	assert.equal(commBody.metadata.total_pages, 2);
	assert.equal(commBody.comments[0].replies.length, 1);

	res = await req("/api/v1/comments?video_id=missing-vid");
	assert.equal(res.status, 200);
	assert.equal((await res.json()).comments.length, 0);

	// Threads with video_id
	res = await req("/api/v1/threads?parent_id=c1&video_id=ep-uuid-1");
	assert.equal(res.status, 200);
	assert.equal((await res.json()).replies[0].comment_id, "r1");
});

test("Utility API serves /api/v1/love (upsert, clamp, validation) and guards /api/v1/subtitle", async () => {
	const app = createArchiveApi();
	registerUtilityRoutes(app);
	const env = buildTestEnv();
	const req = (path, init) => app.fetch(new Request(`https://rtarchive.xyz${path}`, init), env);

	// Initial love count is 0 with no-store
	let res = await req("/api/v1/love?video_id=ep-uuid-1");
	assert.equal(res.status, 200);
	assert.equal(res.headers.get("cache-control"), "no-store");
	assert.deepEqual(await res.json(), { video_id: "ep-uuid-1", likes: 0 });

	// Invalid video_id rejected
	res = await req("/api/v1/love?video_id=bad/id!");
	assert.equal(res.status, 400);

	// POST increments and upserts
	res = await req("/api/v1/love", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ video_id: "ep-uuid-1", delta: 5 }),
	});
	assert.equal(res.status, 200);
	assert.equal(res.headers.get("cache-control"), "no-store");
	assert.deepEqual(await res.json(), { video_id: "ep-uuid-1", likes: 5 });

	// Delta is clamped to [1, 20]
	res = await req("/api/v1/love", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ video_id: "ep-uuid-1", delta: 999 }),
	});
	assert.equal(res.status, 200);
	assert.deepEqual(await res.json(), { video_id: "ep-uuid-1", likes: 25 });

	res = await req("/api/v1/love?video_id=ep-uuid-1");
	assert.deepEqual(await res.json(), { video_id: "ep-uuid-1", likes: 25 });

	// Subtitle allowlist blocks non-archive.org hosts
	res = await req("/api/v1/subtitle?url=https://evil.example.com/sub.vtt");
	assert.equal(res.status, 403);
	res = await req("/api/v1/subtitle");
	assert.equal(res.status, 400);
});

test("sortSeasonsForDisplay puts latest regular season first and pushes Bonus Content to the end", () => {
	const input = [
		{ uuid: "bonus-content-f-kface", attributes: { number: 99, slug: "bonus-content-f-kface", title: "Bonus Content" } },
		{ uuid: "s1", attributes: { number: 1, slug: "f-kface-season-1", title: "Season 1" } },
		{ uuid: "s6", attributes: { number: 6, slug: "f-kface-season-6", title: "Season 6" } },
		{ uuid: "s3", attributes: { number: 3, slug: "f-kface-season-3", title: "Season 3" } },
	];
	const sorted = sortSeasonsForDisplay(input);
	assert.deepEqual(
		sorted.map((s) => s.uuid),
		["s6", "s3", "s1", "bonus-content-f-kface"],
	);
});
