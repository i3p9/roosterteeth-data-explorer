export const CDN_DATA_BASE = "https://cdn.rtarchive.xyz/data/v1";

const MAX_SEASON_CACHE = 16;
const MAX_EPISODE_CACHE = 24;

const showCache = new Map();
const showPending = new Map();
const seasonSlimCache = new Map();
const seasonSlimPending = new Map();
const seasonFullCache = new Map();
const episodeCache = new Map();
const episodePending = new Map();
const randomPoolCache = new Map();
let seasonSlugMapCache = null;

function setBounded(map, key, value, max) {
	map.delete(key);
	map.set(key, value);
	if (map.size > max) {
		map.delete(map.keys().next().value);
	}
}

async function fetchCdnJson(path) {
	const res = await fetch(`${CDN_DATA_BASE}/${path}`);
	if (res.status === 404) return null;
	if (!res.ok) {
		throw new Error(`CDN fetch failed (${res.status}) for ${path}`);
	}
	return res.json();
}

export function getCachedShowBundle(slug) {
	return showCache.get(slug);
}

function isBonusSeason(season) {
	return (
		Boolean(season?.uuid?.startsWith("bonus-content-")) ||
		Boolean(season?.attributes?.slug?.startsWith("bonus-content-")) ||
		season?.attributes?.number === 99
	);
}

/**
 * Orders seasons so index 0 is the latest regular season (e.g. Season 6) and
 * Bonus Content stays cleanly separated at the end instead of taking the default slot.
 */
export function sortSeasonsForDisplay(seasons = []) {
	const regular = [];
	const bonus = [];
	for (const s of seasons) {
		if (isBonusSeason(s)) bonus.push(s);
		else regular.push(s);
	}
	regular.sort((a, b) => (b.attributes?.number ?? 0) - (a.attributes?.number ?? 0));
	return [...regular, ...bonus];
}

export async function fetchShowBundle(slug) {
	if (!slug) return null;
	if (showCache.has(slug)) return showCache.get(slug);
	if (showPending.has(slug)) return showPending.get(slug);

	const req = fetchCdnJson(`shows/${encodeURIComponent(slug)}.json`)
		.then((data) => {
			if (data) {
				const normalized = {
					...data,
					seasons: sortSeasonsForDisplay(data.seasons || []),
				};
				showCache.set(slug, normalized);
				return normalized;
			}
			return data;
		})
		.finally(() => showPending.delete(slug));

	showPending.set(slug, req);
	return req;
}

export function prefetchShowBundle(slug) {
	if (!slug || showCache.has(slug) || showPending.has(slug)) return;
	fetchShowBundle(slug).catch(() => {});
}

export function getCachedSeasonSlim(seasonUuid) {
	return seasonSlimCache.get(seasonUuid);
}

export async function fetchSeasonSlim(seasonUuid) {
	if (!seasonUuid) return [];
	if (seasonSlimCache.has(seasonUuid)) return seasonSlimCache.get(seasonUuid);
	if (seasonSlimPending.has(seasonUuid)) return seasonSlimPending.get(seasonUuid);

	const req = fetchCdnJson(`seasons/${encodeURIComponent(seasonUuid)}.slim.json`)
		.then((data) => {
			const docs = Array.isArray(data?.documents) ? data.documents : [];
			setBounded(seasonSlimCache, seasonUuid, docs, MAX_SEASON_CACHE);
			return docs;
		})
		.finally(() => seasonSlimPending.delete(seasonUuid));

	seasonSlimPending.set(seasonUuid, req);
	return req;
}

export function prefetchSeasonSlim(seasonUuid) {
	if (!seasonUuid || seasonSlimCache.has(seasonUuid) || seasonSlimPending.has(seasonUuid)) {
		return;
	}
	fetchSeasonSlim(seasonUuid).catch(() => {});
}

export async function fetchSeasonFull(seasonUuid) {
	if (!seasonUuid) return [];
	if (seasonFullCache.has(seasonUuid)) return seasonFullCache.get(seasonUuid);
	const data = await fetchCdnJson(
		`seasons/${encodeURIComponent(seasonUuid)}.full.json`,
	);
	const docs = Array.isArray(data?.documents) ? data.documents : [];
	setBounded(seasonFullCache, seasonUuid, docs, MAX_SEASON_CACHE);
	return docs;
}

export async function fetchSeasonSlugMap() {
	if (seasonSlugMapCache) return seasonSlugMapCache;
	seasonSlugMapCache = (await fetchCdnJson("season-slug-to-uuid.json")) || {};
	return seasonSlugMapCache;
}

export async function fetchSeasonFullBySlug(seasonSlug) {
	const map = await fetchSeasonSlugMap();
	const seasonUuid = map[seasonSlug];
	if (!seasonUuid) return [];
	return fetchSeasonFull(seasonUuid);
}

export async function fetchShowEpisodesFull(showUuid) {
	if (!showUuid) return [];
	const data = await fetchCdnJson(
		`shows-episodes/${encodeURIComponent(showUuid)}.full.json`,
	);
	return Array.isArray(data?.documents) ? data.documents : [];
}

/**
 * Fetches full episode document + ordered top-15 compact related videos in ONE
 * CDN request (0 Worker calls, 0 D1 reads).
 */
export async function fetchEpisodeBundleBySlug(slug) {
	if (!slug) return null;
	if (episodeCache.has(slug)) return episodeCache.get(slug);
	if (episodePending.has(slug)) return episodePending.get(slug);

	const req = fetchCdnJson(`episodes/${encodeURIComponent(slug)}.json`)
		.then((data) => {
			if (data?.document) {
				setBounded(episodeCache, slug, data, MAX_EPISODE_CACHE);
			}
			return data;
		})
		.finally(() => episodePending.delete(slug));

	episodePending.set(slug, req);
	return req;
}

export function prefetchEpisodeBySlug(slug) {
	if (!slug || episodeCache.has(slug) || episodePending.has(slug)) return;
	fetchEpisodeBundleBySlug(slug).catch(() => {});
}

/**
 * Fallback for legacy numeric watch URLs like /watch/52804 or /watch/1580-bonus.
 */
export async function fetchEpisodeByLegacyId(id) {
	const res = await fetch(`/api/v1/episode?id=${encodeURIComponent(id)}`);
	if (!res.ok) return null;
	const data = await res.json();
	const doc = data?.documents?.[0];
	if (!doc?.attributes?.slug) return doc ? { document: doc, related: [] } : null;
	// Fetch CDN bundle by slug to also get embedded related videos
	const bundle = await fetchEpisodeBundleBySlug(doc.attributes.slug);
	return bundle || { document: doc, related: [] };
}

/**
 * Loads archived RT comments (with embedded replies) on demand directly from R2 CDN.
 * Treats 404 gracefully as "no archived comments".
 */
export async function fetchArchivedComments(videoId) {
	if (!videoId) return { video_id: videoId, total_comments: 0, comments: [] };
	const data = await fetchCdnJson(`comments/${encodeURIComponent(videoId)}.json`);
	if (!data) {
		return { video_id: videoId, total_comments: 0, comments: [] };
	}
	return {
		video_id: data.video_id || videoId,
		total_comments: data.total_comments ?? (data.comments?.length || 0),
		comments: Array.isArray(data.comments) ? data.comments : [],
	};
}

/**
 * Picks up to `count` unique random episodes for a channel directly from a cached
 * static R2 per-channel JSON list (0 Worker calls, 0 D1 reads).
 */
export async function pickRandomEpisodesForChannel(channelId, count = 10) {
	if (!channelId) return [];
	let pool = randomPoolCache.get(channelId);
	if (!pool) {
		const data = await fetchCdnJson(
			`random/${encodeURIComponent(channelId)}.json`,
		);
		pool = Array.isArray(data?.documents) ? data.documents : [];
		randomPoolCache.set(channelId, pool);
	}
	if (pool.length === 0) return [];
	const target = Math.min(count, pool.length);
	const picked = new Set();
	const result = [];
	while (result.length < target) {
		const idx = Math.floor(Math.random() * pool.length);
		if (!picked.has(idx)) {
			picked.add(idx);
			result.push(pool[idx]);
		}
	}
	return result;
}
