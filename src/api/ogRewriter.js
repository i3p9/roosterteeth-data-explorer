import masterList from "../data/master.json";

const showBySlug = new Map(
	masterList.data.map((show) => [show.attributes.slug, show]),
);

function escapeAttr(str) {
	return String(str ?? "")
		.replaceAll("&", "&amp;")
		.replaceAll('"', "&quot;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;");
}

function makeTitle(slug) {
	return slug
		.split("-")
		.map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ""))
		.join(" ");
}

async function resolvePageMeta(pathname, env) {
	const showMatch = pathname.match(/^\/show\/([^/]+)\/?$/);
	if (showMatch) {
		const slug = decodeURIComponent(showMatch[1]);
		const show = showBySlug.get(slug);
		if (!show) return null;
		const title = `${makeTitle(slug)} // rt-archive`;
		const description = show.attributes?.summary || "Rooster Teeth Archive";
		const image = `https://cdn.rtarchive.xyz/shows/${show.uuid}/title_card.jpg`;
		const preloads = [
			`<link rel="preload" as="image" href="https://cdn.rtarchive.xyz/shows/${escapeAttr(show.uuid)}/cover_1000.webp" />`,
			`<link rel="preload" as="fetch" crossorigin href="https://cdn.rtarchive.xyz/data/v1/shows/${encodeURIComponent(slug)}.json" />`,
		];
		return {
			title,
			description,
			image,
			url: `https://rtarchive.xyz/show/${encodeURIComponent(slug)}`,
			preloads,
		};
	}

	const watchMatch = pathname.match(/^\/watch\/([^/]+)\/?$/);
	if (watchMatch && env?.ARCHIVE_DATA) {
		const slug = decodeURIComponent(watchMatch[1]);
		try {
			const obj = await env.ARCHIVE_DATA.get(`data/v1/episodes/${slug}.json`);
			if (!obj) return null;
			const parsed = await obj.json();
			const ep = parsed?.document;
			if (!ep) return null;
			const title = `${ep.attributes?.title || makeTitle(slug)} / rt-archive`;
			const description =
				ep.attributes?.description?.slice(0, 220) ||
				`${ep.attributes?.show_title || "Rooster Teeth"} archive episode`;
			const image = `https://cdn.rtarchive.xyz/thumbs_medium/${ep.uuid}.jpg`;
			const preloads = [
				`<link rel="preload" as="fetch" crossorigin href="https://cdn.rtarchive.xyz/data/v1/episodes/${encodeURIComponent(slug)}.json" />`,
			];
			return {
				title,
				description,
				image,
				url: `https://rtarchive.xyz/watch/${encodeURIComponent(slug)}`,
				preloads,
			};
		} catch {
			return null;
		}
	}

	return null;
}

/**
 * Rewrites index.html with page-specific OpenGraph tags and CDN preloads on
 * direct HTML loads to /show/:slug and /watch/:slug.
 */
export async function serveHtmlWithMeta(request, env) {
	const url = new URL(request.url);
	const accept = request.headers.get("accept") || "";
	if (request.method !== "GET" || (!accept.includes("text/html") && accept !== "*/*" && accept !== "")) {
		return env.ASSETS.fetch(request);
	}

	const indexReq = new Request(new URL("/index.html", url.origin), {
		method: "GET",
	});
	const baseRes = await env.ASSETS.fetch(indexReq);
	if (!baseRes.ok || typeof HTMLRewriter === "undefined") {
		return baseRes;
	}

	const meta = await resolvePageMeta(url.pathname, env);
	if (!meta) return baseRes;

	const rewriter = new HTMLRewriter()
		.on("title", {
			element(el) {
				el.setInnerContent(meta.title);
			},
		})
		.on('meta[name="description"]', {
			element(el) {
				el.setAttribute("content", meta.description);
			},
		})
		.on('meta[property="og:title"]', {
			element(el) {
				el.setAttribute("content", meta.title);
			},
		})
		.on('meta[property="og:description"]', {
			element(el) {
				el.setAttribute("content", meta.description);
			},
		})
		.on('meta[property="og:image"]', {
			element(el) {
				el.setAttribute("content", meta.image);
			},
		})
		.on('meta[property="og:url"]', {
			element(el) {
				el.setAttribute("content", meta.url);
			},
		})
		.on("head", {
			element(el) {
				for (const tag of meta.preloads) {
					el.append(tag, { html: true });
				}
			},
		});

	const transformed = rewriter.transform(baseRes);
	const headers = new Headers(transformed.headers);
	headers.set("Cache-Control", "public, max-age=0, s-maxage=3600");
	return new Response(transformed.body, {
		status: transformed.status,
		headers,
	});
}
