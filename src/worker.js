import { createArchiveApi } from "./api/archiveApi.js";
import { registerSecondaryRoutes } from "./api/userApi.js";
import { serveHtmlWithMeta } from "./api/ogRewriter.js";
import { fetchPublicApi } from "./lib/publicApiCache.js";

const ALLOWED_ORIGINS = new Set([
	"https://rtarchive.xyz",
	"https://dev.rtarchive.xyz",
]);

const app = createArchiveApi();

app.use("/api/*", async (c, next) => {
	const origin = c.req.header("origin");
	if (origin && ALLOWED_ORIGINS.has(origin)) {
		c.header("Access-Control-Allow-Origin", origin);
		c.header("Access-Control-Allow-Credentials", "true");
		c.header("Access-Control-Allow-Methods", "GET,DELETE,PATCH,POST,PUT,OPTIONS");
		c.header(
			"Access-Control-Allow-Headers",
			"X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization",
		);
		c.header("Vary", "Origin");
		if (c.req.method === "OPTIONS") {
			return c.body(null, 204);
		}
	}
	await next();
});

registerSecondaryRoutes(app);

export default {
	async fetch(request, env, ctx) {
		const url = new URL(request.url);

		if (url.pathname.startsWith("/api/")) {
			return fetchPublicApi(
				request,
				globalThis.caches?.default,
				(promise) => ctx.waitUntil(promise),
				() => app.fetch(request, env, ctx),
			);
		}

		if (
			url.pathname.startsWith("/show/") ||
			url.pathname.startsWith("/watch/")
		) {
			return serveHtmlWithMeta(request, env);
		}

		return env.ASSETS.fetch(request);
	},
};
