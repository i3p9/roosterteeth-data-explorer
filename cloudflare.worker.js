import application from "vinext/server/fetch-handler";
import { fetchPublicApi } from "./src/lib/publicApiCache.js";
import { createArchiveApi, isArchiveApiRequest } from "./src/api/archiveApi.js";

export * from "vinext/server/fetch-handler";

const archiveApi = createArchiveApi();

export default {
	fetch(request, env, ctx) {
		const useCloudflareArchive =
			env?.ARCHIVE_API_BACKEND !== "legacy" &&
			env?.DB &&
			env?.ARCHIVE_DATA &&
			isArchiveApiRequest(request);

		const handler = useCloudflareArchive
			? () => archiveApi.fetch(request, env, ctx)
			: () => application.fetch(request, env, ctx);

		return fetchPublicApi(
			request,
			globalThis.caches?.default,
			(promise) => ctx.waitUntil(promise),
			handler,
		);
	},
};
