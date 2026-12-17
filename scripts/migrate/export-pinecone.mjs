import fs from "node:fs";
import path from "node:path";
import { Pinecone } from "@pinecone-database/pinecone";
import { loadEnvLocal, ensureDir, RAW_DIR } from "./env.mjs";

loadEnvLocal();
ensureDir(RAW_DIR);

const apiKey = process.env.PINECONE_API_KEY;
const host = process.env.PINECONE_DB_URL;
const indexName = process.env.PINECONE_DB_TABLE;

if (!apiKey || !host || !indexName) {
	console.error("Missing Pinecone env vars in .env.local");
	process.exit(1);
}

const pc = new Pinecone({ apiKey });
const index = pc.index(indexName, host);
const ns = index.namespace("");

const idsPath = path.join(RAW_DIR, "pinecone-ids.json");
const vecPath = path.join(RAW_DIR, "pinecone-vectors.f32");
const metaPath = path.join(RAW_DIR, "pinecone-meta.json");

const stats = await index.describeIndexStats();
const dim = stats.dimension;
const expectedCount = stats.totalRecordCount;
console.log(`Pinecone index: ${expectedCount} vectors, dimension ${dim}`);

// Step 1: List all vector IDs (cached if already listed)
let allIds = [];
if (fs.existsSync(idsPath)) {
	allIds = JSON.parse(fs.readFileSync(idsPath, "utf8"));
	console.log(`Loaded ${allIds.length} cached IDs from ${path.relative(process.cwd(), idsPath)}`);
} else {
	console.log("Listing all vector IDs...");
	let paginationToken;
	let pages = 0;
	while (true) {
		const res = await ns.listPaginated({ limit: 100, paginationToken });
		for (const v of res.vectors || []) {
			if (v.id) allIds.push(v.id);
		}
		pages++;
		if (pages % 50 === 0) {
			console.log(`  Listed ${allIds.length} IDs (${pages} pages)...`);
		}
		paginationToken = res.pagination?.next;
		if (!paginationToken) break;
	}
	fs.writeFileSync(idsPath, JSON.stringify(allIds));
	console.log(`Saved ${allIds.length} IDs to ${path.relative(process.cwd(), idsPath)}`);
}

// Step 2: Bulk fetch vectors in batches of 100 with small concurrency
if (
	fs.existsSync(vecPath) &&
	fs.existsSync(metaPath) &&
	fs.statSync(vecPath).size === allIds.length * dim * 4
) {
	console.log("Vectors binary already complete, skipping fetch.");
	process.exit(0);
}

const BATCH_SIZE = 100;
const CONCURRENCY = 6;
const vectors = new Float32Array(allIds.length * dim);
const idToIndex = new Map(allIds.map((id, idx) => [id, idx]));

const batches = [];
for (let i = 0; i < allIds.length; i += BATCH_SIZE) {
	batches.push(allIds.slice(i, i + BATCH_SIZE));
}

let completedBatches = 0;
let fetchedCount = 0;
const missingIds = [];
const start = Date.now();

async function fetchBatchWithRetry(batch, attempt = 1) {
	try {
		const res = await ns.fetch(batch);
		const records = res.records || {};
		for (const id of batch) {
			const rec = records[id];
			const idx = idToIndex.get(id);
			if (rec?.values && rec.values.length === dim) {
				vectors.set(rec.values, idx * dim);
				fetchedCount++;
			} else {
				missingIds.push(id);
			}
		}
	} catch (err) {
		if (attempt >= 4) throw err;
		await new Promise((r) => setTimeout(r, 500 * attempt));
		return fetchBatchWithRetry(batch, attempt + 1);
	}
}

let cursor = 0;
async function worker() {
	while (cursor < batches.length) {
		const bIdx = cursor++;
		await fetchBatchWithRetry(batches[bIdx]);
		completedBatches++;
		if (completedBatches % 40 === 0 || completedBatches === batches.length) {
			const elapsed = ((Date.now() - start) / 1000).toFixed(1);
			console.log(
				`  Fetched ${completedBatches}/${batches.length} batches (${fetchedCount} vectors) in ${elapsed}s`,
			);
		}
	}
}

await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

fs.writeFileSync(vecPath, Buffer.from(vectors.buffer));
fs.writeFileSync(
	metaPath,
	JSON.stringify(
		{
			count: allIds.length,
			fetchedCount,
			missingIds,
			dimension: dim,
			exportedAt: new Date().toISOString(),
		},
		null,
		2,
	),
);

const mb = (fs.statSync(vecPath).size / (1024 * 1024)).toFixed(2);
console.log(
	`Done! Wrote ${fetchedCount} vectors (${mb} MB, ${missingIds.length} missing) in ${((Date.now() - start) / 1000).toFixed(1)}s`,
);
