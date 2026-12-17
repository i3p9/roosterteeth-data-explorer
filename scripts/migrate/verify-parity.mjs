/**
 * Replay-and-diff parity & latency verification script.
 *
 * Compares responses from a legacy origin (MongoDB/Pinecone/Postgres, e.g. https://rtarchive.xyz)
 * against a candidate origin (new Cloudflare R2 + D1 Hono Worker, e.g. preview URL or http://127.0.0.1:4173).
 *
 * Usage:
 *   node scripts/migrate/verify-parity.mjs --legacy https://rtarchive.xyz --candidate http://127.0.0.1:4173
 */

const args = process.argv.slice(2);
function getArg(flag, fallback) {
	const idx = args.indexOf(flag);
	if (idx !== -1 && args[idx + 1]) return args[idx + 1];
	const eq = args.find((a) => a.startsWith(`${flag}=`));
	return eq ? eq.split("=")[1] : fallback;
}

const legacyBase = getArg("--legacy", "https://rtarchive.xyz").replace(/\/$/, "");
const candidateBase = getArg("--candidate", "http://127.0.0.1:4173").replace(/\/$/, "");

const CASES = [
	{
		name: "show by slug",
		path: "/api/v1/show?show_slug=red-web",
		check: (a, b) => compareDocIds(a.documents, b.documents),
	},
	{
		name: "show by uuid",
		path: "/api/v1/show?show_id=86c5ae58-3346-4068-a5f5-6fa0809e973b",
		check: (a, b) => compareDocIds(a.documents, b.documents),
	},
	{
		name: "episode by slug",
		path: "/api/v1/episode?slug=f-kface-season-6-ff202",
		check: (a, b) => compareSingleDoc(a.documents?.[0], b.documents?.[0]),
	},
	{
		name: "episode by numeric id",
		path: "/api/v1/episode?id=roosterteeth-52804",
		check: (a, b) => compareSingleDoc(a.documents?.[0], b.documents?.[0]),
	},
	{
		name: "episode batch by uuid",
		path: "/api/v1/episode?uuid=8413e36c-7d47-44bc-a265-baf6d69f3633",
		check: (a, b) => compareSingleDoc(a.documents?.[0], b.documents?.[0]),
	},
	{
		name: "episodes by season_id",
		path: "/api/v1/episodes?season_id=d849bf60-fea9-4262-b9ed-d8e8c88d5974",
		check: (a, b) => compareDocIds(a.documents, b.documents),
	},
	{
		name: "episodes by season_slug",
		path: "/api/v1/episodes?season_slug=f-kface-season-6",
		check: (a, b) => compareDocIds(a.documents, b.documents),
	},
	{
		name: "season by uuid",
		path: "/api/v1/season?uuid=d849bf60-fea9-4262-b9ed-d8e8c88d5974",
		check: (a, b) => compareDocIds(a.documents, b.documents),
	},
	{
		name: "recommendation (shape & count)",
		path: "/api/v1/recommendation?uuid=8413e36c-7d47-44bc-a265-baf6d69f3633&limit=10",
		check: (a, b) => {
			if (!Array.isArray(b.documents) || b.documents.length === 0) {
				return "candidate returned 0 recommendations";
			}
			const hasSelf = b.documents.some(
				(d) => d.uuid === "8413e36c-7d47-44bc-a265-baf6d69f3633",
			);
			if (hasSelf) return "candidate included self in recommendations";
			const missingArchive = b.documents.some((d) => !("attributes" in d));
			if (missingArchive) return "candidate doc missing attributes";
			return `ok (legacy=${a.documents?.length ?? 0}, candidate=${b.documents.length})`;
		},
	},
	{
		name: "search (title + all channels)",
		path: "/api/v1/search?q=minecraft&channel_key=all&limit=10",
		check: (a, b) =>
			b.documents?.length > 0
				? `ok (legacy=${a.documents?.length ?? 0}, candidate=${b.documents.length})`
				: "candidate returned 0 search results",
	},
	{
		name: "search (channel filter)",
		path: "/api/v1/search?q=minecraft&channel_key=achievement-hunter&limit=10",
		check: (a, b) => {
			if (!b.documents?.length) return "candidate returned 0 filtered results";
			const wrongChannel = b.documents.find(
				(d) => d.attributes?.channel_slug !== "achievement-hunter",
			);
			if (wrongChannel) {
				return `wrong channel returned: ${wrongChannel.attributes?.channel_slug}`;
			}
			return `ok (candidate=${b.documents.length})`;
		},
	},
	{
		name: "autocomplete",
		path: "/api/v1/autocomplete?q=red%20web&limit=5",
		check: (a, b) =>
			b.documents?.length > 0 && b.documents[0]?.attributes?.title
				? `ok (candidate=${b.documents.length}, top="${b.documents[0].attributes.title}")`
				: "candidate returned invalid/empty autocomplete",
	},
	{
		name: "comments (archived RT)",
		path: "/api/v1/comments?video_id=8413e36c-7d47-44bc-a265-baf6d69f3633&limit=20&page=1",
		check: (a, b) => {
			if (String(a.metadata?.total_comments) !== String(b.metadata?.total_comments)) {
				return `total_comments mismatch: legacy=${a.metadata?.total_comments} vs candidate=${b.metadata?.total_comments}`;
			}
			const aIds = (a.comments || []).map((c) => c.comment_id);
			const bIds = (b.comments || []).map((c) => c.comment_id);
			if (JSON.stringify(aIds) !== JSON.stringify(bIds)) {
				return `comment_id order/set mismatch (legacy=${aIds.length}, candidate=${bIds.length})`;
			}
			return `ok (${bIds.length} comments, total=${b.metadata.total_comments})`;
		},
	},
	{
		name: "random (channel)",
		path: "/api/v1/random?channel_id=75ba87e8-06fd-4482-bad9-52a4da2c6181",
		check: (_a, b) =>
			b.documents?.length === 10
				? "ok (10 random episodes)"
				: `expected 10 docs, got ${b.documents?.length}`,
	},
];

function stripMongoId(doc) {
	if (!doc || typeof doc !== "object") return doc;
	const { _id, ...rest } = doc;
	return rest;
}

function compareSingleDoc(legacyDoc, candDoc) {
	if (!legacyDoc || !candDoc) {
		return `missing doc (legacy=${Boolean(legacyDoc)}, candidate=${Boolean(candDoc)})`;
	}
	const a = stripMongoId(legacyDoc);
	const b = stripMongoId(candDoc);
	if (a.uuid !== b.uuid || a.id !== b.id || a.attributes?.slug !== b.attributes?.slug) {
		return `identity mismatch: ${a.uuid}/${a.id} vs ${b.uuid}/${b.id}`;
	}
	const aKeys = Object.keys(a.attributes || {}).sort();
	const bKeys = Object.keys(b.attributes || {}).sort();
	if (JSON.stringify(aKeys) !== JSON.stringify(bKeys)) {
		return `attribute keys differ: legacy=${aKeys.join(",")} vs candidate=${bKeys.join(",")}`;
	}
	return `ok (uuid=${b.uuid}, files=${b.archive?.files?.length ?? 0})`;
}

function compareDocIds(aDocs = [], bDocs = []) {
	if (aDocs.length !== bDocs.length) {
		return `length mismatch: legacy=${aDocs.length} vs candidate=${bDocs.length}`;
	}
	const aIds = aDocs.map((d) => d.uuid).sort();
	const bIds = bDocs.map((d) => d.uuid).sort();
	if (JSON.stringify(aIds) !== JSON.stringify(bIds)) {
		return "UUID set mismatch";
	}
	return `ok (${bDocs.length} docs exact match)`;
}

async function timedJson(url) {
	const t0 = performance.now();
	const res = await fetch(url, { headers: { Accept: "application/json" } });
	const ms = Math.round(performance.now() - t0);
	let body = null;
	try {
		body = await res.json();
	} catch {
		body = null;
	}
	return { status: res.status, ms, body, cache: res.headers.get("cache-status") || res.headers.get("cf-cache-status") || "-" };
}

console.log(`Comparing legacy (${legacyBase}) vs candidate (${candidateBase})\n`);
let failures = 0;

for (const tc of CASES) {
	const [leg, cand] = await Promise.all([
		timedJson(`${legacyBase}${tc.path}`),
		timedJson(`${candidateBase}${tc.path}`),
	]);
	if (leg.status !== cand.status) {
		failures++;
		console.log(`FAIL  ${tc.name}: status legacy=${leg.status} (${leg.ms}ms) vs candidate=${cand.status} (${cand.ms}ms)`);
		continue;
	}
	const result = tc.check(leg.body, cand.body);
	const ok = result.startsWith("ok");
	if (!ok) failures++;
	console.log(
		`${ok ? "PASS" : "FAIL"}  ${tc.name.padEnd(32)} legacy=${String(leg.ms).padStart(4)}ms  cand=${String(cand.ms).padStart(4)}ms [${cand.cache}]  ${result}`,
	);
}

console.log(`\nSummary: ${CASES.length - failures}/${CASES.length} passed.`);
process.exit(failures > 0 ? 1 : 0);
