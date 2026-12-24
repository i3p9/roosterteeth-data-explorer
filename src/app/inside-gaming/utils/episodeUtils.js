import compressedMaster from "../data/compressed_master.json";
import { getProperShowName } from "../data/utils";

export const findEpisodeById = (episodeId) => {
	for (const showArray of compressedMaster) {
		const show = showArray[0];
		const episode = show.episodes.find((ep) => ep.id === episodeId);
		if (episode) {
			return { episode, show };
		}
	}
	return { episode: null, show: null };
};

export const constructVideoUrl = (showSlug, fileName) => {
	const urlPrefix = "https://archive.org/download/inside-gaming-archive/";
	const fullUrl = urlPrefix + showSlug + "/" + fileName;
	return encodeURI(fullUrl);
};

export const getThumbnailUrl = (fileName) => {
	return `https://cdn.rtarchive.xyz/ig/thumbs/${fileName.replace(
		".mp4",
		".jpg"
	)}`;
};

export const getOtherShows = (currentShowSlug, count = 3) => {
	return compressedMaster
		.filter((showArray) => showArray[0].show_slug !== currentShowSlug)
		.slice(0, count)
		.map((showArray) => showArray[0]);
};

export const findShowBySlug = (showSlug) => {
	return compressedMaster.find(
		(showArray) =>
			showArray[0]?.show_slug?.toLowerCase() === showSlug?.toLowerCase()
	);
};

export const searchInsideGamingEpisodes = (query) => {
	const trimmed = query.trim().toLowerCase();
	if (!trimmed) return [];
	const terms = trimmed.split(/\s+/);
	const results = [];

	for (const showArray of compressedMaster) {
		const show = showArray[0];
		const properName = getProperShowName(show.show_slug).toLowerCase();
		for (const episode of show.episodes) {
			const haystack = [
				episode.title,
				properName,
				episode.air_date !== "N/A" ? episode.air_date : "",
				...(episode.games || []),
			]
				.join(" ")
				.toLowerCase();
			if (terms.every((t) => haystack.includes(t))) {
				results.push({ episode, show });
			}
		}
	}
	return results;
};