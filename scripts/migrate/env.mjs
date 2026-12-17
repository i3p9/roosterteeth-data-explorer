import fs from "node:fs";
import path from "node:path";

export function loadEnvLocal() {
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

export function ensureDir(dirPath) {
	fs.mkdirSync(dirPath, { recursive: true });
	return dirPath;
}

export const MIGRATION_ROOT = path.resolve(process.cwd(), "migration-data");
export const RAW_DIR = path.join(MIGRATION_ROOT, "raw");
export const R2_V1_DIR = path.join(MIGRATION_ROOT, "r2", "data", "v1");
export const D1_DIR = path.join(MIGRATION_ROOT, "d1");
