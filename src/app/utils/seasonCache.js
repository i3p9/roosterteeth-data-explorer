import {
	fetchSeasonSlim,
	getCachedSeasonSlim,
} from "@/lib/archiveCdn";

export const getCachedSeason = (seasonUuid) => {
	return getCachedSeasonSlim(seasonUuid);
};

export const cacheSeason = () => {
	// Managed inside archiveCdn bounded cache.
};

export const loadSeason = async (seasonUuid) => {
	return fetchSeasonSlim(seasonUuid);
};
