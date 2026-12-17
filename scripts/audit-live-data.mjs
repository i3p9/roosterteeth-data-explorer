import fs from "node:fs";
import path from "node:path";
import { MongoClient } from "mongodb";
import { Pinecone } from "@pinecone-database/pinecone";
import { Client as PgClient } from "pg";

function loadEnvLocal() {
	const envPath = path.resolve(process.cwd(), ".env.local");
	if (!fs.existsSync(envPath)) return;
	const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
	for (const line of lines) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith("#")) continue;
		const eq = trimmed.indexOf("=");
		if (eq === -1) continue;
		const key = trimmed.slice(0, eq).trim();
		let val = trimmed.slice(eq + 1).trim();
		if (
			(val.startsWith('"') && val.endsWith('"')) ||
			(val.startsWith("'") && val.endsWith("'"))
		) {
			val = val.slice(1, -1);
		}
		if (!(key in process.env)) {
			process.env[key] = val;
		}
	}
}

async function auditMongo() {
	const uri = process.env.MONGODB_URI;
	if (!uri) return { error: "Missing MONGODB_URI" };

	const client = new MongoClient(uri, {
		serverSelectionTimeoutMS: 10000,
		connectTimeoutMS: 10000,
	});

	try {
		await client.connect();
		const db = client.db("roosterteeth_site");
		const collections = await db.listCollections().toArray();
		const collectionCounts = {};
		for (const col of collections) {
			collectionCounts[col.name] = await db
				.collection(col.name)
				.estimatedDocumentCount();
		}

		// Audit shows
		const shows = await db
			.collection("shows")
			.find({}, { projection: { _id: 0 } })
			.toArray();
		const showTopKeys = new Set();
		const showAttrKeys = new Set();
		const showSlugs = new Set();
		const showUuids = new Set();
		let dupShowSlugs = 0;
		let dupShowUuids = 0;
		for (const s of shows) {
			for (const k of Object.keys(s)) showTopKeys.add(k);
			for (const k of Object.keys(s.attributes || {})) showAttrKeys.add(k);
			if (showSlugs.has(s.attributes?.slug)) dupShowSlugs++;
			else showSlugs.add(s.attributes?.slug);
			if (showUuids.has(s.uuid)) dupShowUuids++;
			else showUuids.add(s.uuid);
		}

		// Compare shows with src/data/master.json
		const master = JSON.parse(
			fs.readFileSync(path.resolve("src/data/master.json"), "utf8"),
		);
		const masterUuids = new Set(master.data.map((s) => s.uuid));
		const inMongoNotMaster = shows
			.filter((s) => !masterUuids.has(s.uuid))
			.map((s) => s.attributes?.slug || s.uuid);
		const inMasterNotMongo = master.data
			.filter((s) => !showUuids.has(s.uuid))
			.map((s) => s.attributes?.slug || s.uuid);

		// Audit episodes via streaming cursor
		const cursor = db
			.collection("episodes")
			.find({}, { projection: { _id: 0 } });

		let totalEpisodes = 0;
		const types = {};
		const topKeysByType = {};
		const attrKeysByType = {};
		const archiveKeys = new Set();
		const uuidSeen = new Set();
		const slugCount = new Map();
		const idCount = new Map();
		const idTypeCount = new Map();
		const channelCounts = new Map();
		const seasonIds = new Set();
		const seasonSlugs = new Set();

		let dupUuids = 0;
		let missingSlug = 0;
		let missingSeasonId = 0;
		let missingShowId = 0;
		let missingChannelId = 0;
		let withArchiveId = 0;
		let darkArchive = 0;
		let withSubtitles = 0;
		let withCommentsGt0 = 0;
		let totalJsonBytes = 0;
		let slimJsonBytes = 0;
		const sampleByType = {};

		for await (const doc of cursor) {
			totalEpisodes++;
			const t = doc.type || "unknown";
			types[t] = (types[t] || 0) + 1;
			topKeysByType[t] ??= new Set();
			attrKeysByType[t] ??= new Set();
			for (const k of Object.keys(doc)) topKeysByType[t].add(k);
			for (const k of Object.keys(doc.attributes || {})) {
				attrKeysByType[t].add(k);
			}
			if (doc.archive) {
				for (const k of Object.keys(doc.archive)) archiveKeys.add(k);
			}
			if (!sampleByType[t]) {
				sampleByType[t] = {
					id: doc.id,
					type: doc.type,
					uuid: doc.uuid,
					attrSampleKeys: Object.keys(doc.attributes || {}),
					hasArchive: Boolean(doc.archive),
				};
			}

			if (uuidSeen.has(doc.uuid)) dupUuids++;
			else uuidSeen.add(doc.uuid);

			const slug = doc.attributes?.slug;
			if (!slug) missingSlug++;
			else slugCount.set(slug, (slugCount.get(slug) || 0) + 1);

			idCount.set(doc.id, (idCount.get(doc.id) || 0) + 1);
			const idTypeKey = `${doc.id}:${t}`;
			idTypeCount.set(idTypeKey, (idTypeCount.get(idTypeKey) || 0) + 1);

			if (!doc.attributes?.season_id) missingSeasonId++;
			else seasonIds.add(doc.attributes.season_id);
			if (doc.attributes?.season_slug) seasonSlugs.add(doc.attributes.season_slug);
			if (!doc.attributes?.show_id) missingShowId++;
			if (!doc.attributes?.channel_id) missingChannelId++;

			const ch = doc.attributes?.channel_slug || "unknown";
			channelCounts.set(ch, (channelCounts.get(ch) || 0) + 1);

			if (doc.archive?.id) withArchiveId++;
			if (doc.archive?.status === "dark") darkArchive++;
			if (doc.archive?.has_subtitle) withSubtitles++;
			if ((doc.attributes?.comments || 0) > 0) withCommentsGt0++;

			const fullStr = JSON.stringify(doc);
			totalJsonBytes += Buffer.byteLength(fullStr);

			const slimDoc = {
				...doc,
				archive: doc.archive
					? {
							id: doc.archive.id,
							status: doc.archive.status,
							has_subtitle: doc.archive.has_subtitle,
						}
					: null,
			};
			slimJsonBytes += Buffer.byteLength(JSON.stringify(slimDoc));
		}

		const dupSlugsList = [...slugCount.entries()]
			.filter(([, c]) => c > 1)
			.slice(0, 10);
		const dupIds = [...idCount.values()].filter((c) => c > 1).length;
		const dupIdTypes = [...idTypeCount.entries()]
			.filter(([, c]) => c > 1)
			.slice(0, 10);

		return {
			collections: collectionCounts,
			shows: {
				count: shows.length,
				dupShowSlugs,
				dupShowUuids,
				topKeys: [...showTopKeys].sort(),
				attrKeys: [...showAttrKeys].sort(),
				masterJsonCount: master.data.length,
				inMongoNotMaster: inMongoNotMaster.slice(0, 20),
				inMongoNotMasterCount: inMongoNotMaster.length,
				inMasterNotMongo: inMasterNotMongo.slice(0, 20),
				inMasterNotMongoCount: inMasterNotMongo.length,
			},
			episodes: {
				total: totalEpisodes,
				types,
				dupUuids,
				dupSlugCount: [...slugCount.values()].filter((c) => c > 1).length,
				dupSlugsSample: dupSlugsList,
				dupNumericIds: dupIds,
				dupIdTypeCount: [...idTypeCount.values()].filter((c) => c > 1).length,
				dupIdTypesSample: dupIdTypes,
				missingSlug,
				missingSeasonId,
				missingShowId,
				missingChannelId,
				distinctSeasonIds: seasonIds.size,
				distinctSeasonSlugs: seasonSlugs.size,
				withArchiveId,
				darkArchive,
				withSubtitles,
				withCommentsGt0,
				totalJsonMB: Number((totalJsonBytes / (1024 * 1024)).toFixed(2)),
				slimJsonMB: Number((slimJsonBytes / (1024 * 1024)).toFixed(2)),
				topKeysByType: Object.fromEntries(
					Object.entries(topKeysByType).map(([k, s]) => [k, [...s].sort()]),
				),
				attrKeysByType: Object.fromEntries(
					Object.entries(attrKeysByType).map(([k, s]) => [k, [...s].sort()]),
				),
				archiveKeys: [...archiveKeys].sort(),
				topChannels: [...channelCounts.entries()]
					.sort((a, b) => b[1] - a[1])
					.slice(0, 15),
				sampleByType,
			},
		};
	} finally {
		await client.close();
	}
}

async function auditPinecone() {
	const apiKey = process.env.PINECONE_API_KEY;
	const host = process.env.PINECONE_DB_URL;
	const indexName = process.env.PINECONE_DB_TABLE;
	if (!apiKey || !host || !indexName) {
		return { error: "Missing Pinecone env vars" };
	}

	const pc = new Pinecone({ apiKey });
	const index = pc.index(indexName, host);
	const stats = await index.describeIndexStats();

	let listSupported = false;
	let sampleListIds = [];
	let fetchValuesSupported = false;
	let sampleVectorDim = null;
	let listError = null;

	try {
		const listed = await index.namespace("").listPaginated({ limit: 5 });
		listSupported = true;
		sampleListIds = (listed.vectors || []).map((v) => v.id);
		if (sampleListIds.length > 0) {
			const fetched = await index.namespace("").fetch(sampleListIds.slice(0, 2));
			const records = fetched.records || {};
			const first = Object.values(records)[0];
			if (first?.values?.length) {
				fetchValuesSupported = true;
				sampleVectorDim = first.values.length;
			}
		}
	} catch (err) {
		listError = err.message;
	}

	return {
		stats,
		listSupported,
		sampleListIds,
		fetchValuesSupported,
		sampleVectorDim,
		listError,
	};
}

async function auditPostgres() {
	const client = new PgClient({
		user: process.env.PG_DB_USER,
		host: process.env.PG_DB_HOST,
		database: process.env.PG_DB_NAME,
		password: process.env.PG_DB_PASSWORD,
		port: process.env.PG_DB_PORT,
		connectionTimeoutMillis: 10000,
	});

	try {
		await client.connect();

		const tablesRes = await client.query(`
			SELECT
				relname AS table_name,
				n_live_tup AS approx_rows,
				pg_size_pretty(pg_total_relation_size(relid)) AS total_size,
				pg_total_relation_size(relid) AS total_bytes,
				pg_size_pretty(pg_relation_size(relid)) AS table_only_size
			FROM pg_stat_user_tables
			ORDER BY pg_total_relation_size(relid) DESC
		`);

		const commentsSummary = await client.query(`
			SELECT
				COUNT(*)::bigint AS total_rows,
				COUNT(*) FILTER (WHERE parent_id IS NULL)::bigint AS top_level_rows,
				COUNT(*) FILTER (WHERE parent_id IS NOT NULL)::bigint AS reply_rows,
				COUNT(DISTINCT video_id)::bigint AS distinct_videos,
				COUNT(DISTINCT video_id) FILTER (WHERE parent_id IS NULL)::bigint AS distinct_videos_with_top_level
			FROM comments
		`);

		// Check if replies can have nested replies (depth > 2)
		const nestedDepthRes = await client.query(`
			SELECT COUNT(*)::bigint AS nested_replies
			FROM comments c
			JOIN comments p ON c.parent_id = p.comment_id
			WHERE p.parent_id IS NOT NULL
		`);

		// Check distribution of top-level comments per video & estimate capped JSON bytes
		const distRes = await client.query(`
			WITH per_video AS (
				SELECT video_id, COUNT(*)::bigint AS cnt
				FROM comments
				WHERE parent_id IS NULL
				GROUP BY video_id
			)
			SELECT
				MAX(cnt)::bigint AS max_top_per_video,
				ROUND(AVG(cnt), 1) AS avg_top_per_video,
				COUNT(*) FILTER (WHERE cnt > 100)::bigint AS videos_over_100
			FROM per_video
		`);

		// Check average comment text length to estimate R2 JSON size
		const avgLenRes = await client.query(`
			SELECT
				ROUND(AVG(LENGTH(COALESCE(comment, ''))), 1) AS avg_comment_chars,
				MAX(LENGTH(COALESCE(comment, ''))) AS max_comment_chars
			FROM comments
		`);

		// Check live tables (exact counts & date ranges where applicable)
		const liveTables = {};
		for (const tbl of ["live_comments", "liked_videos", "search_history"]) {
			try {
				const cnt = await client.query(`SELECT COUNT(*)::bigint AS c FROM ${tbl}`);
				const cols = await client.query(
					`SELECT column_name FROM information_schema.columns WHERE table_name = $1 ORDER BY ordinal_position`,
					[tbl],
				);
				liveTables[tbl] = {
					count: Number(cnt.rows[0].c),
					columns: cols.rows.map((r) => r.column_name),
				};
				const tsCol = cols.rows
					.map((r) => r.column_name)
					.find((c) => c === "created_at" || c === "timestamp" || c === "searched_at");
				if (tsCol) {
					const range = await client.query(
						`SELECT MIN(${tsCol}) AS min_ts, MAX(${tsCol}) AS max_ts FROM ${tbl}`,
					);
					liveTables[tbl].minTs = range.rows[0].min_ts;
					liveTables[tbl].maxTs = range.rows[0].max_ts;
				}
			} catch (err) {
				liveTables[tbl] = { error: err.message };
			}
		}

		// Sample comments columns
		const commentCols = await client.query(
			`SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'comments' ORDER BY ordinal_position`,
		);

		return {
			tables: tablesRes.rows,
			comments: {
				columns: commentCols.rows,
				summary: commentsSummary.rows[0],
				nestedRepliesDepthGt2: Number(nestedDepthRes.rows[0].nested_replies),
				distribution: distRes.rows[0],
				textLength: avgLenRes.rows[0],
			},
			liveTables,
		};
	} finally {
		await client.end();
	}
}

loadEnvLocal();

const report = {
	auditedAt: new Date().toISOString(),
	mongodb: null,
	pinecone: null,
	postgres: null,
};

console.error("Auditing MongoDB...");
try {
	report.mongodb = await auditMongo();
} catch (err) {
	report.mongodb = { error: err.message };
}

console.error("Auditing Pinecone...");
try {
	report.pinecone = await auditPinecone();
} catch (err) {
	report.pinecone = { error: err.message };
}

console.error("Auditing Postgres...");
try {
	report.postgres = await auditPostgres();
} catch (err) {
	report.postgres = { error: err.message };
}

console.log(JSON.stringify(report, null, 2));
