import React, { useEffect, useRef, useState } from "react";
import { useParams, useNavigate, Link } from "react-router";
import {
	LuChevronLeft,
	LuChevronRight,
	LuDownload,
} from "react-icons/lu";
import NavBar from "../../../components/molecules/NavBar/NavBar";
import VideoPlayer from "../../../components/molecules/VideoPlayer/VideoJS";
import { formatSecondToRunTime } from "@/data/utils/utils";
import SidebarEpisodeCard from "../../components/SidebarEpisodeCard";
import MobileSidebar from "../../components/MobileSidebar";
import ShowSection from "../../components/ShowSection";
import {
	findEpisodeById,
	constructVideoUrl,
	getOtherShows,
} from "../../utils/episodeUtils";
import { getProperShowName, formatAirDate } from "../../data/utils";

const IGVideoPlayer = ({ videoUrl }) => {
	return (
		<div
			className='video-wrapper rounded-lg overflow-hidden bg-black'
			style={{ "--media-border-radius": "0.5rem" }}
		>
			<VideoPlayer src={videoUrl} autoPlay={true} />
		</div>
	);
};

const EpisodePage = () => {
	const params = useParams();
	const navigate = useNavigate();
	const sidebarListRef = useRef(null);
	const [currentEpisode, setCurrentEpisode] = useState(null);
	const [currentShow, setCurrentShow] = useState(null);
	const [videoUrl, setVideoUrl] = useState("");
	const [otherShows, setOtherShows] = useState([]);

	useEffect(() => {
		window.scrollTo(0, 0);
	}, [params.episode_id]);

	useEffect(() => {
		const { episode: foundEpisode, show: foundShow } =
			findEpisodeById(params.episode_id);

		if (foundEpisode && foundShow) {
			setCurrentEpisode(foundEpisode);
			setCurrentShow(foundShow);
			setVideoUrl(
				constructVideoUrl(foundShow.show_slug, foundEpisode.file_name)
			);
			setOtherShows(getOtherShows(foundShow.show_slug));
		} else {
			setCurrentEpisode(null);
			setCurrentShow(null);
		}
	}, [params.episode_id]);

	// Keep active episode visible inside the desktop sidebar without moving window scroll
	useEffect(() => {
		const container = sidebarListRef.current;
		if (!container || !currentEpisode) return;
		const activeEl = container.querySelector('[data-active="true"]');
		if (!activeEl) return;
		const offsetTop = activeEl.offsetTop - container.offsetTop;
		const targetTop =
			offsetTop - container.clientHeight / 2 + activeEl.clientHeight / 2;
		container.scrollTo({ top: Math.max(0, targetTop), behavior: "auto" });
	}, [currentEpisode?.id]);

	const handleEpisodeClick = (episode) => {
		navigate(`/inside-gaming/watch/${episode.id}`);
	};

	if (!currentEpisode || !currentShow) {
		return (
			<>
				<NavBar title='Inside Gaming' previousLink='/inside-gaming' renderHome />
				<div className='container mx-auto px-4 py-12 text-center'>
					<h1 className='text-2xl font-bold text-color-primary mb-3'>
						Episode Not Found
					</h1>
					<Link
						to='/inside-gaming'
						className='text-sm text-color-secondary hover:text-color-primary underline'
					>
						Back to Inside Gaming Archive
					</Link>
				</div>
			</>
		);
	}

	const currentIndex = currentShow.episodes.findIndex(
		(ep) => ep.id === currentEpisode.id
	);
	const prevEpisode =
		currentIndex > 0 ? currentShow.episodes[currentIndex - 1] : null;
	const nextEpisode =
		currentIndex >= 0 && currentIndex < currentShow.episodes.length - 1
			? currentShow.episodes[currentIndex + 1]
			: null;
	const formattedDate = formatAirDate(currentEpisode.air_date);

	return (
		<>
			<NavBar
				previousLink={`/inside-gaming/show/${currentShow.show_slug}`}
				title='Inside Gaming / watch'
				renderHome
			/>
			<div className='container mx-auto px-4 py-4'>
				<div className='flex flex-col lg:flex-row gap-4 items-start'>
					{/* Player + Video Info */}
					<div className='w-full lg:w-8/12 min-w-0'>
						{videoUrl && <IGVideoPlayer videoUrl={videoUrl} />}

						{/* Title & Action Controls */}
						<div className='mt-3 flex flex-col sm:flex-row sm:items-start justify-between gap-3'>
							<div className='min-w-0'>
								<h1 className='font-bold text-xl sm:text-2xl text-color-primary leading-snug'>
									{currentEpisode.title}
								</h1>
								<p className='text-sm font-medium text-color-secondary mt-1'>
									<Link
										to={`/inside-gaming/show/${currentShow.show_slug}`}
										className='hover:text-color-primary hover:underline'
									>
										{getProperShowName(currentShow.show_slug)}
									</Link>
									<span className='tabular-nums'>
										{" "}
										• Episode {currentEpisode.episode} of{" "}
										{currentShow.episodes.length}
									</span>
								</p>
							</div>

							<div className='flex items-center gap-1.5 shrink-0'>
								<button
									type='button'
									disabled={!prevEpisode}
									onClick={() => prevEpisode && handleEpisodeClick(prevEpisode)}
									aria-label='Previous episode'
									className='inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-color-primary border border-color-secondary text-color-primary hover:bg-color-secondary disabled:opacity-40 disabled:pointer-events-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500'
								>
									<LuChevronLeft className='w-3.5 h-3.5' />
									Prev
								</button>
								<button
									type='button'
									disabled={!nextEpisode}
									onClick={() => nextEpisode && handleEpisodeClick(nextEpisode)}
									aria-label='Next episode'
									className='inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-color-primary border border-color-secondary text-color-primary hover:bg-color-secondary disabled:opacity-40 disabled:pointer-events-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500'
								>
									Next
									<LuChevronRight className='w-3.5 h-3.5' />
								</button>
								{videoUrl && (
									<a
										href={videoUrl}
										target='_blank'
										rel='noreferrer'
										download={currentEpisode.file_name}
										className='inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-color-primary border border-color-secondary text-color-primary hover:bg-color-secondary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500'
									>
										<LuDownload className='w-3.5 h-3.5' />
										Download
									</a>
								)}
							</div>
						</div>

						{/* Structured Metadata Box */}
						<div className='mt-3 rounded-lg bg-color-primary border border-color-secondary px-3.5 py-3 text-sm'>
							<p className='text-color-secondary tabular-nums'>
								<span className='font-medium text-color-primary'>
									{formatSecondToRunTime(Math.trunc(currentEpisode.duration))}
								</span>
								{" • "}
								{currentEpisode.resolution}p
								{formattedDate && <span> • {formattedDate}</span>}
							</p>
							{currentEpisode.games?.length > 0 && (
								<p className='text-color-secondary mt-1.5 leading-relaxed'>
									<span className='font-medium text-color-primary'>
										Games played:
									</span>{" "}
									{currentEpisode.games.join(", ")}
								</p>
							)}
						</div>
					</div>

					{/* Desktop Sidebar */}
					<aside className='hidden lg:flex lg:flex-col lg:w-4/12 border border-color-secondary rounded-lg overflow-hidden bg-color-primary'>
						<div className='bg-color-secondary px-3.5 py-2.5 flex items-baseline justify-between gap-2 border-b border-color-secondary'>
							<h2 className='text-sm font-semibold text-color-primary truncate'>
								<Link
									to={`/inside-gaming/show/${currentShow.show_slug}`}
									className='hover:underline'
								>
									{getProperShowName(currentShow.show_slug)}
								</Link>
							</h2>
							<span className='text-xs text-color-secondary tabular-nums shrink-0'>
								{currentEpisode.episode} / {currentShow.episodes.length}
							</span>
						</div>

						<div
							ref={sidebarListRef}
							className='max-h-[520px] overflow-y-auto p-1.5 space-y-1'
						>
							{currentShow.episodes.map((episode) => (
								<SidebarEpisodeCard
									key={episode.id}
									episode={episode}
									isActive={episode.id === currentEpisode.id}
									onClick={() => handleEpisodeClick(episode)}
								/>
							))}
						</div>
					</aside>
				</div>

				{/* Mobile / Tablet Sidebar */}
				<div className='lg:hidden mt-4'>
					<MobileSidebar
						currentShow={currentShow}
						currentEpisode={currentEpisode}
						handleEpisodeClick={handleEpisodeClick}
					/>
				</div>

				{/* Other Shows Section */}
				<div className='mt-10 pt-6 border-t border-color-secondary'>
					<h2 className='text-xl font-bold text-color-primary mb-5'>
						Other Shows
					</h2>
					{otherShows.map((show) => (
						<ShowSection key={show.show_slug} show={show} maxEpisodes={5} />
					))}
				</div>
			</div>
		</>
	);
};

export default EpisodePage;
