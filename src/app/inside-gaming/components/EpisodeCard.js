import React from "react";
import { Link } from "react-router";
import { formatSecondsToDuration } from "@/data/utils/utils";
import { formatAirDate } from "../data/utils";
import { getThumbnailUrl } from "../utils/episodeUtils";

const EpisodeCard = ({ episode, showLabel }) => {
	const thumbnailUrl = getThumbnailUrl(episode.file_name);
	const formattedDate = formatAirDate(episode.air_date);
	const metaParts = [
		showLabel || null,
		`Episode ${episode.episode}`,
		formattedDate || null,
	].filter(Boolean);
	const subtitle = metaParts.join(" • ");

	const badgeText = episode.duration
		? formatSecondsToDuration(Math.trunc(episode.duration))
		: `${episode.resolution}p`;

	return (
		<Link
			to={`/inside-gaming/watch/${episode.id}`}
			className='group block h-full bg-color-primary border border-zinc-300/80 dark:border-zinc-700/70 hover:border-zinc-400 dark:hover:border-zinc-500 rounded-lg overflow-hidden transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-600 dark:focus-visible:ring-zinc-300'
		>
			{/* Mobile layout - horizontal */}
			<div className='flex sm:hidden min-h-22'>
				<div className='relative w-36 shrink-0 bg-zinc-900 overflow-hidden'>
					<img
						src={thumbnailUrl}
						alt={episode.title}
						className='w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300'
						loading='lazy'
					/>
					<div className='absolute bottom-1 right-1 bg-black/80 text-white px-1.5 py-0.5 rounded text-[11px] font-medium tabular-nums'>
						{badgeText}
					</div>
				</div>
				<div className='flex-1 min-w-0 p-2.5 flex flex-col justify-center'>
					<h4 className='text-sm font-medium leading-snug text-color-primary line-clamp-2 mb-1'>
						{episode.title}
					</h4>
					<div className='text-xs text-color-secondary truncate'>
						{subtitle}
					</div>
				</div>
			</div>

			{/* Desktop layout - vertical */}
			<div className='hidden sm:flex sm:flex-col h-full'>
				<div className='relative aspect-video bg-zinc-900 overflow-hidden'>
					<img
						src={thumbnailUrl}
						alt={episode.title}
						className='w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300'
						loading='lazy'
					/>
					<div className='absolute bottom-1.5 right-1.5 bg-black/80 text-white px-1.5 py-0.5 rounded text-xs font-medium tabular-nums'>
						{badgeText}
					</div>
				</div>
				<div className='p-3 flex-1 flex flex-col justify-between gap-1.5'>
					<h4 className='text-sm font-medium leading-snug text-color-primary line-clamp-2'>
						{episode.title}
					</h4>
					<div className='text-xs text-color-secondary truncate'>
						{subtitle}
					</div>
				</div>
			</div>
		</Link>
	);
};

export default EpisodeCard;
