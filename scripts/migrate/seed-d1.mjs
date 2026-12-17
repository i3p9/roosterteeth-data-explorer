import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { D1_DIR } from "./env.mjs";

const args = process.argv.slice(2);
const dbName = args.find((a) => !a.startsWith("--")) || "rtarchive-catalog";
const isRemote = args.includes("--remote");
const runFts = args.includes("--fts");
const maxWritesArg = args.find((a) => a.startsWith("--max-writes="));
const maxWrites = maxWritesArg
	? Number(maxWritesArg.split("=")[1])
	: isRemote
		? 85000
		: Infinity;

const statePath = path.join(
	D1_DIR,
	isRemote ? "seed-state-remote.json" : "seed-state-local.json",
);
const schemaPath = path.join(D1_DIR, "schema.sql");
const ftsPath = path.join(D1_DIR, "fts-rebuild.sql");
const chunksDir = path.join(D1_DIR, "chunks");

function loadState() {
	if (fs.existsSync(statePath)) {
		return JSON.parse(fs.readFileSync(statePath, "utf8"));
	}
	return {
		schemaApplied: false,
		completedChunks: [],
		ftsBuilt: false,
		totalRowsWritten: 0,
		runs: [],
	};
}

function saveState(state) {
	fs.writeFileSync(statePath, JSON.stringify(state, null, 2));
}

const wranglerBin = path.resolve(process.cwd(), "node_modules/.bin/wrangler");

function runWranglerSqlFile(filePath) {
	const modeFlag = isRemote ? "--remote" : "--local";
	const out = execFileSync(
		wranglerBin,
		[
			"d1",
			"execute",
			dbName,
			modeFlag,
			"--yes",
			"--json",
			"--file",
			filePath,
		],
		{ encoding: "utf8", maxBuffer: 100 * 1024 * 1024 },
	);
	let rowsWritten = 0;
	let rowsRead = 0;
	try {
		const parsed = JSON.parse(out);
		const arr = Array.isArray(parsed) ? parsed : [parsed];
		for (const entry of arr) {
			if (entry?.meta?.rows_written) rowsWritten += entry.meta.rows_written;
			if (entry?.meta?.rows_read) rowsRead += entry.meta.rows_read;
		}
	} catch {
		// wrangler sometimes prints non-JSON banner lines before JSON array
		const idx = out.indexOf("[");
		if (idx !== -1) {
			const parsed = JSON.parse(out.slice(idx));
			for (const entry of parsed) {
				if (entry?.meta?.rows_written) rowsWritten += entry.meta.rows_written;
				if (entry?.meta?.rows_read) rowsRead += entry.meta.rows_read;
			}
		}
	}
	return { rowsWritten, rowsRead };
}

const state = loadState();

if (!state.schemaApplied) {
	console.log(`Applying schema to ${dbName} (${isRemote ? "remote" : "local"})...`);
	const res = runWranglerSqlFile(schemaPath);
	state.schemaApplied = true;
	state.totalRowsWritten += res.rowsWritten;
	saveState(state);
	console.log(`  Schema applied (rows_written=${res.rowsWritten}).`);
}

if (runFts) {
	console.log(`Rebuilding FTS5 index on ${dbName} (${isRemote ? "remote" : "local"})...`);
	const start = Date.now();
	const res = runWranglerSqlFile(ftsPath);
	state.ftsBuilt = true;
	state.totalRowsWritten += res.rowsWritten;
	state.runs.push({
		at: new Date().toISOString(),
		type: "fts-rebuild",
		rowsWritten: res.rowsWritten,
		rowsRead: res.rowsRead,
	});
	saveState(state);
	console.log(
		`  FTS5 rebuilt in ${((Date.now() - start) / 1000).toFixed(1)}s (rows_written=${res.rowsWritten}, rows_read=${res.rowsRead}).`,
	);
	process.exit(0);
}

const chunkFiles = fs
	.readdirSync(chunksDir)
	.filter((f) => f.endsWith(".sql"))
	.sort();
const doneSet = new Set(state.completedChunks);
const remaining = chunkFiles.filter((f) => !doneSet.has(f));

console.log(
	`Chunks: ${doneSet.size}/${chunkFiles.length} already done, ${remaining.length} remaining. Session write cap: ${maxWrites}.`,
);

let sessionWritten = 0;
let sessionChunks = 0;
const start = Date.now();

for (const chunkName of remaining) {
	// Estimate next chunk write cost from average so we don't overshoot daily cap
	const avgPerChunk =
		sessionChunks > 0 ? sessionWritten / sessionChunks : 2500;
	if (sessionWritten + avgPerChunk > maxWrites) {
		console.log(
			`Stopping cleanly before max-writes cap (${sessionWritten} written this run, cap=${maxWrites}). Resume after UTC midnight!`,
		);
		break;
	}

	const chunkPath = path.join(chunksDir, chunkName);
	const res = runWranglerSqlFile(chunkPath);
	sessionWritten += res.rowsWritten;
	sessionChunks++;
	state.completedChunks.push(chunkName);
	state.totalRowsWritten += res.rowsWritten;
	saveState(state);

	if (sessionChunks % 5 === 0 || state.completedChunks.length === chunkFiles.length) {
		const elapsed = ((Date.now() - start) / 1000).toFixed(1);
		console.log(
			`  [${state.completedChunks.length}/${chunkFiles.length}] ${chunkName}: chunk_writes=${res.rowsWritten}, session_writes=${sessionWritten}, total_writes=${state.totalRowsWritten} (${elapsed}s)`,
		);
	}
}

state.runs.push({
	at: new Date().toISOString(),
	type: "episodes-seed",
	chunks: sessionChunks,
	rowsWritten: sessionWritten,
});
saveState(state);

console.log(
	`Seed pass done: ${state.completedChunks.length}/${chunkFiles.length} chunks complete, total rows_written=${state.totalRowsWritten}.`,
);
