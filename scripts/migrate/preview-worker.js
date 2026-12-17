import { createArchiveApi } from "../../src/api/archiveApi.js";
import { fetchPublicApi } from "../../src/lib/publicApiCache.js";

const app = createArchiveApi();

export default {
	fetch(request, env, ctx) {
		return fetchPublicApi(
			request,
			globalThis.caches?.default,
			(promise) => ctx.waitUntil(promise),
			() => app.fetch(request, env, ctx),
		);
	},
};
