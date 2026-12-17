import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const base = process.argv[2] ?? process.env.TEST_BASE_URL ?? "http://127.0.0.1:4173";
const artifacts = process.env.TEST_ARTIFACT_DIR ?? "/tmp/rt-cloudflare-smoke";
const episodeSlug = "f-kface-season-6-ff202";
const results = [];
await mkdir(artifacts, { recursive: true });

async function getJson(path, options) {
	const response = await fetch(`${base}${path}`, options);
	assert.equal(response.status, 200, `${path}: HTTP ${response.status}`);
	return response.json();
}

const { documents: [episode] } = await getJson(`/api/v1/episode?slug=${episodeSlug}`);
assert.equal(episode.attributes.slug, episodeSlug);

const searchRes = await getJson("/api/v1/search?q=minecraft&channel_key=all&limit=3");
assert.ok(searchRes.documents.length > 0, "FTS5 search returns results");

const loveRes = await fetch(`${base}/api/v1/love?video_id=${episode.uuid}`);
assert.equal(loveRes.status, 200);
assert.match(loveRes.headers.get("cache-control") ?? "", /no-store/i);
assert.equal(typeof (await loveRes.json()).likes, "number");

assert.equal((await fetch(`${base}/api/v1/episode`)).status, 400);
assert.equal((await fetch(`${base}/api/v1/subtitle?url=https://example.com/a.vtt`)).status, 403);
results.push("API checks: episode, FTS5 search, love counter, validation");

const chrome =
	process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ??
	"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const browser = await chromium.launch({
	executablePath: existsSync(chrome) ? chrome : undefined,
	headless: true,
});

try {
	for (const mobile of [false, true]) {
		const context = await browser.newContext({
			viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
		});
		await context.route("https://www.googletagmanager.com/**", (route) =>
			route.fulfill({ contentType: "application/javascript", body: "" }),
		);
		const page = await context.newPage();
		const errors = [];
		page.on("pageerror", (error) => errors.push(error.message));

		// Home -> Show page (verify F**KFACE defaults to Season 6, not Bonus Content)
		await page.goto(`${base}/show/f-kface`);
		const seasonBtn = page.getByRole("button", { name: /^Season 6$/ });
		await seasonBtn.waitFor({ timeout: 15000 });
		await seasonBtn.click();
		await page.getByRole("option", { name: /Season 99 \(Bonus\)/ }).waitFor();
		await page.keyboard.press("Escape");

		// Filter & screenshot
		await page.locator('a[href^="/watch/"] h1').first().waitFor();
		await page.getByPlaceholder("Filter...").fill("202");
		await page.getByPlaceholder("Filter...").fill("");
		await page.screenshot({
			path: `${artifacts}/${mobile ? "mobile" : "desktop"}.png`,
			fullPage: false,
		});

		// Watch page: video player + LoveButton + archived comments on demand (no live comments)
		const initialLoveRes = page.waitForResponse(
			(res) => res.url().includes("/api/v1/love") && res.request().method() === "GET" && res.status() === 200,
		);
		await page.goto(`${base}/watch/${episodeSlug}`);
		await page.locator("video").first().waitFor({ timeout: 15000 });
		const { likes: beforeCount } = await (await initialLoveRes).json();
		const loveBtn = page.getByRole("button", { name: /Love this video/i });
		await loveBtn.waitFor();
		assert.equal(await page.getByText(/rt-archive comments/i).count(), 0);
		if (!mobile) {
			const postPromise = page.waitForResponse(
				(res) => res.url().includes("/api/v1/love") && res.request().method() === "POST" && res.status() === 200,
			);
			for (let i = 0; i < 5; i++) {
				await loveBtn.click();
				if (i === 4) {
					await page.screenshot({ path: `${artifacts}/love-burst.png`, fullPage: false });
				}
			}
			const postBody = await (await postPromise).json();
			assert.equal(postBody.likes, beforeCount + 5, "LoveButton 5-click burst persisted +5 to D1");
		}

		assert.deepEqual(errors, [], `${mobile ? "Mobile" : "Desktop"} browser errors`);
		await context.close();
		results.push(`${mobile ? "Mobile" : "Desktop"}: show Season 6 default, Bonus Content option, watch player, LoveButton`);
	}

	// Random wheel spin
	const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
	await context.route("https://www.googletagmanager.com/**", (route) =>
		route.fulfill({ contentType: "application/javascript", body: "" }),
	);
	const page = await context.newPage();
	const errors = [];
	page.on("pageerror", (error) => errors.push(error.message));
	await page.goto(`${base}/random`);
	await page.locator("canvas").first().waitFor({ timeout: 15000 });
	await page.getByRole("button", { name: "SPIN", exact: true }).click();
	await page.getByRole("link", { name: "WATCH NOW", exact: true }).waitFor({ timeout: 30000 });
	assert.deepEqual(errors, [], "Random wheel browser errors");
	await context.close();
	results.push("Random wheel spin and modal");
} finally {
	await browser.close();
}

console.log(JSON.stringify({ base, passed: results, screenshots: artifacts }, null, 2));
