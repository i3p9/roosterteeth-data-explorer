import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { RAW_DIR } from "./env.mjs";

const idsPath = path.join(RAW_DIR, "pinecone-ids.json");
const vecPath = path.join(RAW_DIR, "pinecone-vectors.f32");
const metaPath = path.join(RAW_DIR, "pinecone-meta.json");
const topkBinPath = path.join(RAW_DIR, "pinecone-topk.i32");
const outJsonPath = path.join(RAW_DIR, "recommendations-top20.json");

const ids = JSON.parse(fs.readFileSync(idsPath, "utf8"));
const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
const N = ids.length;
const D = meta.dimension;
const TOP_K = 20;

const cSrc = path.resolve("scripts/migrate/topk_cosine.c");
const binExec = path.join(RAW_DIR, "topk_cosine");

console.log("Compiling Apple Accelerate BLAS cosine top-K helper...");
execFileSync("cc", ["-O3", "-framework", "Accelerate", cSrc, "-o", binExec], {
	stdio: "inherit",
});

const start = Date.now();
console.log(`Computing exact top-${TOP_K} cosine similarity for ${N} x ${D} vectors...`);
execFileSync(binExec, [vecPath, String(N), String(D), topkBinPath], {
	stdio: "inherit",
});

const rawBuf = fs.readFileSync(topkBinPath);
const indices = new Int32Array(
	rawBuf.buffer,
	rawBuf.byteOffset,
	rawBuf.byteLength / 4,
);

const missingSet = new Set(meta.missingIds || []);
const result = {};
for (let i = 0; i < N; i++) {
	const srcId = ids[i];
	if (missingSet.has(srcId)) continue;
	const neighbors = [];
	const base = i * TOP_K;
	for (let k = 0; k < TOP_K; k++) {
		const idx = indices[base + k];
		if (idx >= 0 && idx < N && idx !== i) {
			neighbors.push(ids[idx]);
		}
	}
	result[srcId] = neighbors;
}

fs.writeFileSync(outJsonPath, JSON.stringify(result));
const mb = (fs.statSync(outJsonPath).size / (1024 * 1024)).toFixed(2);
console.log(
	`Wrote ${Object.keys(result).length} ordered top-${TOP_K} lists (${mb} MB) in ${((Date.now() - start) / 1000).toFixed(1)}s`,
);
