import { videoProgressService } from "@/services/videoProgressService";

export const getVideoProgress = async (episodes) => {
	const episodeUuids = episodes.map((episode) => episode.uuid);
	const progress = await Promise.all(
		episodeUuids.map((id) => videoProgressService.getProgress(id)),
	);
	return episodes.map((episode, index) => ({
		...episode,
		progress: progress[index],
	}));
};

export const getContinueWatchingData = async (limit = 10, offset = 0) => {
	const data = await videoProgressService.getData(limit, offset);
	const episodeUuids = data.map((item) => item.uuid);
	let finalData = [];
	if (episodeUuids.length > 0) {
		try {
			const res = await fetch(
				`/api/v1/episode?uuid=${encodeURIComponent(episodeUuids.join(","))}`,
			);
			if (res.ok) {
				const body = await res.json();
				const responseData = body.documents || [];
				if (responseData.length > 0) {
					finalData = data
						.map((item) => {
							const epData = responseData.find(
								(episode) => episode.uuid === item.uuid,
							);
							return epData ? { ...epData, watchData: { ...item } } : null;
						})
						.filter(Boolean);
				}
			}
		} catch (error) {
			console.error("error episode api: ", error);
		}
	}
	return finalData;
};
