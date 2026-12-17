import { useEffect, useState } from "react";
import { useParams } from "react-router";
import masterList from "@/data/master.json";
import { makeTitle } from "@/data/utils/utils";
import {
	fetchShowBundle,
	getCachedShowBundle,
	fetchSeasonSlim,
	getCachedSeasonSlim,
} from "@/lib/archiveCdn";
import NavBar from "@/app/components/molecules/NavBar/NavBar";
import ShowInfo from "@/app/components/molecules/ShowInfo/ShowInfo";
import ShowPageClientSide from "../../components/molecules/ShowPageClientSide/ShowPageClientSide";
import NotFound from "@/app/not-found";

const showBySlug = new Map(
	masterList.data.map((show) => [show.attributes.slug, show]),
);

export default function ShowPage() {
	const { showuuid } = useParams();
	const showInfo = showBySlug.get(showuuid);

	const cachedBundle = getCachedShowBundle(showuuid);
	const initialCachedSeasonUuid = cachedBundle?.seasons?.[0]?.uuid;

	const [showData, setShowData] = useState(() =>
		cachedBundle ? { data: cachedBundle.seasons } : null,
	);
	const [initialEpisodes, setInitialEpisodes] = useState(() =>
		initialCachedSeasonUuid
			? getCachedSeasonSlim(initialCachedSeasonUuid) || null
			: null,
	);
	const [loading, setLoading] = useState(!cachedBundle);
	const [error, setError] = useState(false);

	useEffect(() => {
		window.scrollTo(0, 0);
	}, [showuuid]);

	useEffect(() => {
		if (!showInfo) return;
		document.title = `${makeTitle(showuuid)} // rt-archive`;

		let cancelled = false;
		const cached = getCachedShowBundle(showuuid);
		if (cached) {
			setShowData({ data: cached.seasons });
			const firstSeasonUuid = cached.seasons?.[0]?.uuid;
			const cachedEps = firstSeasonUuid
				? getCachedSeasonSlim(firstSeasonUuid)
				: [];
			if (cachedEps) {
				setInitialEpisodes(cachedEps);
				setLoading(false);
				return;
			}
		} else {
			setShowData(null);
			setInitialEpisodes(null);
			setLoading(true);
		}
		setError(false);

		fetchShowBundle(showuuid)
			.then(async (bundle) => {
				if (cancelled) return;
				const seasons = bundle?.seasons || [];
				setShowData({ data: seasons });
				const firstSeason = seasons[0];
				if (firstSeason?.uuid) {
					const eps = await fetchSeasonSlim(firstSeason.uuid);
					if (!cancelled) setInitialEpisodes(eps);
				} else {
					setInitialEpisodes([]);
				}
			})
			.catch((err) => {
				console.error("Failed to load show bundle:", err);
				if (!cancelled) setError(true);
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});

		return () => {
			cancelled = true;
		};
	}, [showuuid, showInfo]);

	if (!showInfo) {
		return <NotFound />;
	}

	return (
		<>
			<NavBar previousLink='/' title='rt-archive / show' hideBorder />
			<ShowInfo show={showInfo} />
			{showData ? (
				<ShowPageClientSide
					key={showuuid}
					showSlug={showuuid}
					initialShowData={showData}
					initialEpisodes={initialEpisodes}
				/>
			) : error ? (
				<p className='text-center text-color-secondary my-8'>
					Could not load seasons. Please refresh and try again.
				</p>
			) : loading ? (
				<div className='my-8 grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4'>
					{Array.from({ length: 8 }).map((_, idx) => (
						<div
							key={idx}
							className='aspect-video rounded-lg bg-color-primary animate-pulse'
						/>
					))}
				</div>
			) : null}
		</>
	);
}
