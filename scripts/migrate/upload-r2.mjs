import path from "node:path";
import { spawnSync } from "node:child_process";
import { loadEnvLocal, R2_V1_DIR } from "./env.mjs";

loadEnvLocal();

const accountId =
	process.env.CLOUDFLARE_ACCOUNT_ID || "df8d9266df341c6e0d65c2bdc79fda56";
const bucket = process.env.R2_BUCKET_NAME || "images";
const accessKeyId = process.env.R2_ACCESS_KEY_ID;
const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;

if (!accessKeyId || !secretAccessKey) {
	console.error(
		"Missing R2_ACCESS_KEY_ID or R2_SECRET_ACCESS_KEY in .env.local.\n" +
			"Create an R2 API Token in Cloudflare Dashboard -> R2 -> Manage R2 API Tokens\n" +
			`(Object Read & Write, scoped to bucket "${bucket}") and add both to .env.local.`,
	);
	process.exit(1);
}

const dryRun = process.argv.includes("--dry-run");
const onlySubdir = process.argv.find((a) => a.startsWith("--only="))?.split("=")[1];

const srcDir = onlySubdir ? path.join(R2_V1_DIR, onlySubdir) : R2_V1_DIR;
const dstPath = onlySubdir
	? `r2:${bucket}/data/v1/${onlySubdir}`
	: `r2:${bucket}/data/v1`;

const args = [
	"copy",
	srcDir,
	dstPath,
	"--transfers",
	"64",
	"--checkers",
	"32",
	"--fast-list",
	"--s3-no-check-bucket",
	"--s3-upload-concurrency",
	"4",
	"--header-upload",
	"Cache-Control: public, max-age=31536000, immutable",
	"--stats",
	"10s",
	"--stats-one-line",
];

if (dryRun) args.push("--dry-run");

console.log(
	`${dryRun ? "[DRY RUN] " : ""}Uploading ${path.relative(process.cwd(), srcDir)} -> ${dstPath}...`,
);

const res = spawnSync("rclone", args, {
	stdio: "inherit",
	env: {
		...process.env,
		RCLONE_CONFIG_R2_TYPE: "s3",
		RCLONE_CONFIG_R2_PROVIDER: "Cloudflare",
		RCLONE_CONFIG_R2_ACCESS_KEY_ID: accessKeyId,
		RCLONE_CONFIG_R2_SECRET_ACCESS_KEY: secretAccessKey,
		RCLONE_CONFIG_R2_ENDPOINT: `https://${accountId}.r2.cloudflarestorage.com`,
		RCLONE_CONFIG_R2_ACL: "private",
	},
});

process.exit(res.status ?? 1);
