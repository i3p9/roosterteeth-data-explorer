import fs from "node:fs";
import path from "node:path";
import { Client as PgClient } from "pg";
import { loadEnvLocal, ensureDir, R2_V1_DIR, RAW_DIR } from "./env.mjs";

loadEnvLocal();
const commentsOutDir = ensureDir(path.join(R2_V1_DIR, "comments"));
ensureDir(RAW_DIR);

const MAX_TOP_LEVEL = 100;
const MAX_REPLIES_PER_PARENT = 50;

const client = new PgClient({
	user: process.env.PG_DB_USER,
	host: process.env.PG_DB_HOST,
	database: process.env.PG_DB_NAME,
	password: process.env.PG_DB_PASSWORD,
	port: process.env.PG_DB_PORT,
	connectionTimeoutMillis: 15000,
});

function formatCommentRow(row) {
	return {
		comment_id: row.comment_id,
		video_id: row.video_id,
		parent_id: row.parent_id,
		comment: row.comment,
		spoiler: row.spoiler,
		likes_count: row.likes_count,
		child_comments_count: row.child_comments_count,
		staff_member_has_replied: row.staff_member_has_replied,
		created_by_staff: row.created_by_staff,
		created_at:
			row.created_at instanceof Date
				? row.created_at.toISOString()
				: row.created_at,
		user_name: row.user_name,
		user_status: row.user_status,
	};
}

try {
	const start = Date.now();
	await client.connect();
	console.log("Fetching archived comments from Postgres in chunks by video_id...");

	// Fetch distinct video_ids first so we can stream in deterministic batches
	const videoRes = await client.query(`
		SELECT DISTINCT video_id
		FROM comments
		WHERE parent_id IS NULL
		ORDER BY video_id
	`);
	const videoIds = videoRes.rows.map((r) => r.video_id);
	console.log(`Found ${videoIds.length} videos with top-level archived comments.`);

	const BATCH_SIZE = 500;
	let filesWritten = 0;
	let totalBytes = 0;
	let totalTopComments = 0;
	let totalReplies = 0;

	for (let i = 0; i < videoIds.length; i += BATCH_SIZE) {
		const batchIds = videoIds.slice(i, i + BATCH_SIZE);

		const rowsRes = await client.query(
			`
			SELECT
				comment_id, video_id, parent_id, comment, spoiler, likes_count,
				child_comments_count, staff_member_has_replied, created_by_staff,
				created_at, user_name, user_status
			FROM comments
			WHERE video_id = ANY($1::uuid[])
			ORDER BY video_id, created_at DESC
			`,
			[batchIds],
		);

		// Group by video_id -> topLevel & repliesByParent
		const byVideo = new Map();
		for (const rawRow of rowsRes.rows) {
			const row = formatCommentRow(rawRow);
			let entry = byVideo.get(row.video_id);
			if (!entry) {
				entry = { top: [], replies: new Map() };
				byVideo.set(row.video_id, entry);
			}
			if (row.parent_id === null) {
				if (entry.top.length < MAX_TOP_LEVEL) {
					entry.top.push(row);
				}
			} else {
				let list = entry.replies.get(row.parent_id);
				if (!list) {
					list = [];
					entry.replies.set(row.parent_id, list);
				}
				if (list.length < MAX_REPLIES_PER_PARENT) {
					list.push(row);
				}
			}
		}

		for (const videoId of batchIds) {
			const entry = byVideo.get(videoId);
			if (!entry || entry.top.length === 0) continue;

			const comments = entry.top.map((c) => {
				const replies = entry.replies.get(c.comment_id) || [];
				totalReplies += replies.length;
				return replies.length > 0 ? { ...c, replies } : c;
			});
			totalTopComments += comments.length;

			const payload = JSON.stringify({
				video_id: videoId,
				total_comments: comments.length,
				comments,
			});

			const outPath = path.join(commentsOutDir, `${videoId}.json`);
			fs.writeFileSync(outPath, payload);
			totalBytes += Buffer.byteLength(payload);
			filesWritten++;
		}

		if (
			(i / BATCH_SIZE + 1) % 10 === 0 ||
			i + BATCH_SIZE >= videoIds.length
		) {
			const elapsed = ((Date.now() - start) / 1000).toFixed(1);
			console.log(
				`  Processed ${Math.min(i + BATCH_SIZE, videoIds.length)}/${videoIds.length} videos (${filesWritten} files, ${(totalBytes / (1024 * 1024)).toFixed(1)} MB) in ${elapsed}s`,
			);
		}
	}

	const summary = {
		filesWritten,
		totalTopComments,
		totalReplies,
		totalMB: Number((totalBytes / (1024 * 1024)).toFixed(2)),
		maxTopLevel: MAX_TOP_LEVEL,
		maxRepliesPerParent: MAX_REPLIES_PER_PARENT,
		exportedAt: new Date().toISOString(),
	};
	fs.writeFileSync(
		path.join(RAW_DIR, "comments-export-summary.json"),
		JSON.stringify(summary, null, 2),
	);
	console.log("Comments export complete:", summary);
} finally {
	await client.end();
}
