import { useState, useRef, useEffect, useCallback } from "react";
import { firstSeriesInNewSite } from "@/data/utils/data";
import {
	fetchEpisodeBundleBySlug,
	fetchEpisodeByLegacyId,
	fetchSeasonSlim,
} from "@/lib/archiveCdn";

const LEGACY_ID_RE = /^(?:roosterteeth-)?\d+(?:-bonus)?$/;

export const useEpisodePlayer = (episodeSlug, initialEpisodeData) => {
	const [nowPlayingEpisodeSlug, setNowPlayingEpisodeSlug] =
		useState(episodeSlug);
	const [isUnavailable, setIsUnavailable] = useState(false);
	const [isOnNewSite, setIsOnNewSite] = useState(false);
	const [wasArchived, setWasArchived] = useState(true);
	const [episode, setEpisode] = useState(initialEpisodeData);
	const [relatedVideos, setRelatedVideos] = useState([]);
	const [relatedLoading, setRelatedLoading] = useState(true);
	const [nextEpisodes, setNextEpisodes] = useState();
	const [nextEpisodesLoading, setNextEpisodesLoading] = useState(false);
	const [downloadData, setDownloadData] = useState({});
	const previousSeasonIdRef = useRef(null);
	const autoPlayNextSlugRef = useRef(null);

	useEffect(() => {
		setNowPlayingEpisodeSlug(episodeSlug);
	}, [episodeSlug]);

	useEffect(() => {
		if (!nowPlayingEpisodeSlug) return;
		let cancelled = false;

		const loadEpisode = async () => {
			setRelatedLoading(true);
			try {
				const isLegacyId = LEGACY_ID_RE.test(nowPlayingEpisodeSlug);
				const bundle = isLegacyId
					? await fetchEpisodeByLegacyId(nowPlayingEpisodeSlug)
					: await fetchEpisodeBundleBySlug(nowPlayingEpisodeSlug);

				if (cancelled) return;
				const doc = bundle?.document;
				if (doc) {
					setEpisode(doc);
					setRelatedVideos(bundle.related || []);
					setDownloadData({
						...(doc.archive || {}),
						uuid: doc.uuid,
						slug: doc.attributes.slug,
					});
					// Canonicalize legacy numeric URLs to the episode slug
					if (isLegacyId && doc.attributes?.slug) {
						window.history.replaceState(
							null,
							"",
							`/watch/${doc.attributes.slug}`,
						);
						setNowPlayingEpisodeSlug(doc.attributes.slug);
					}
				}
			} catch (error) {
				console.error("Failed to load episode:", error);
			} finally {
				if (!cancelled) setRelatedLoading(false);
			}
		};

		loadEpisode();
		return () => {
			cancelled = true;
		};
	}, [nowPlayingEpisodeSlug]);

	useEffect(() => {
		if (!episode) return;
		let cancelled = false;

		document.title = `${episode.attributes.title} / rt-archive`;
		setIsOnNewSite(
			firstSeriesInNewSite.includes(episode.attributes.show_slug),
		);

		if (episode.archive?.status === "dark") {
			setIsUnavailable(true);
		} else {
			setIsUnavailable(false);
		}

		if (!episode.archive?.id) {
			setWasArchived(false);
			setIsUnavailable(true);
		} else {
			setWasArchived(true);
			if (episode.archive?.status !== "dark") {
				setIsUnavailable(false);
			}
		}

		const currentSeasonId = episode.attributes.season_id;
		if (currentSeasonId && previousSeasonIdRef.current !== currentSeasonId) {
			setNextEpisodesLoading(true);
			fetchSeasonSlim(currentSeasonId)
				.then((docs) => {
					if (!cancelled) {
						setNextEpisodes(docs);
						previousSeasonIdRef.current = currentSeasonId;
					}
				})
				.catch((error) => console.error("Failed to load season:", error))
				.finally(() => {
					if (!cancelled) setNextEpisodesLoading(false);
				});
		}

		return () => {
			cancelled = true;
		};
	}, [episode]);

	useEffect(() => {
		if (nextEpisodes) {
			const currentIndex = nextEpisodes.findIndex(
				(ep) => ep.attributes.slug === nowPlayingEpisodeSlug,
			);
			const nextEpisode = nextEpisodes[currentIndex + 1];
			autoPlayNextSlugRef.current = nextEpisode?.attributes?.slug || null;
		}
	}, [nextEpisodes, nowPlayingEpisodeSlug]);

	const handleVideoEnd = useCallback(() => {
		const nextSlug = autoPlayNextSlugRef.current;
		if (nextSlug) {
			window.history.replaceState(null, "", `/watch/${nextSlug}`);
			setNowPlayingEpisodeSlug(nextSlug);
		} else {
			console.warn("autoPlayNextSlug is undefined");
		}
	}, []);

	return {
		nowPlayingEpisodeSlug,
		setNowPlayingEpisodeSlug,
		isUnavailable,
		isOnNewSite,
		wasArchived,
		episode,
		relatedVideos,
		relatedLoading,
		nextEpisodes,
		nextEpisodesLoading,
		downloadData,
		handleVideoEnd,
	};
};
