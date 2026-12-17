import fs from "node:fs";
import path from "node:path";
import { MongoClient } from "mongodb";
import { loadEnvLocal, ensureDir, RAW_DIR } from "./env.mjs";

loadEnvLocal();
ensureDir(RAW_DIR);

const uri = process.env.MONGODB_URI;
if (!uri) {
	console.error("Missing MONGODB_URI in .env.local");
	process.exit(1);
}

const client = new MongoClient(uri, {
	serverSelectionTimeoutMS: 10000,
	connectTimeoutMS: 10000,
});

try {
	await client.connect();
	const db = client.db("roosterteeth_site");

	for (const colName of ["shows", "seasons", "seasons_old", "episodes"]) {
		const start = Date.now();
		console.log(`Exporting MongoDB collection: ${colName}...`);
		const docs = await db
			.collection(colName)
			.find({}, { projection: { _id: 0 } })
			.toArray();
		const outPath = path.join(RAW_DIR, `mongo-${colName}.json`);
		fs.writeFileSync(outPath, JSON.stringify(docs));
		const mb = (fs.statSync(outPath).size / (1024 * 1024)).toFixed(2);
		console.log(
			`  Wrote ${docs.length} docs (${mb} MB) to ${path.relative(process.cwd(), outPath)} in ${((Date.now() - start) / 1000).toFixed(1)}s`,
		);
	}
} finally {
	await client.close();
}
