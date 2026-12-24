import React from "react";
import { LuPlay } from "react-icons/lu";
import { formatSecondsToDuration } from "@/data/utils/utils";
import { formatAirDate } from "../data/utils";
import { getThumbnailUrl } from "../utils/episodeUtils";

const SidebarEpisodeCard = ({ episode, isActive, onClick }) => {
	const thumbnailUrl = getThumbnailUrl(episode.file_name);
	const formattedDate = formatAirDate(episode.air_date);
	const badgeText = episode.duration
		? formatSecondsToDuration(Math.trunc(episode.duration))
		: `${episode.resolution}p`;

	return (
		<button
			type='button'
			onClick={onClick}
			aria-current={isActive ? "true" : undefined}
			data-active={isActive ? "true" : undefined}
			className={`group w-full text-left flex items-stretch rounded-md overflow-hidden transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-600 dark:focus-visible:ring-zinc-300 ${
				isActive
					? "bg-color-secondary ring-1 ring-zinc-500 dark:ring-zinc-300"
					: "bg-color-primary hover:bg-zinc-300/70 dark:hover:bg-zinc-700/70"
			}`}
		>
			<div className='relative w-28 shrink-0 aspect-video bg-zinc-900 overflow-hidden'>
				<img
					src={thumbnailUrl}
					alt={episode.title}
					className='w-full h-full object-cover'
					loading='lazy'
				/>
				<div className='absolute bottom-1 right-1 bg-black/80 text-white px-1 py-0.5 rounded text-[11px] font-medium tabular-nums leading-none'>
					{badgeText}
				</div>
				{isActive && (
					<div className='absolute inset-0 bg-black/45 flex items-center justify-center'>
						<span className='w-6 h-6 rounded-full bg-zinc-100 text-zinc-900 flex items-center justify-center shadow-sm'>
							<LuPlay className='w-3 h-3 fill-current ml-0.5' />
						</span>
					</div>
				)}
			</div>
			<div className='flex-1 min-w-0 px-2.5 py-1.5 flex flex-col justify-center gap-0.5'>
				<h4 className='text-xs font-medium leading-snug text-color-primary line-clamp-2'>
					{episode.title}
				</h4>
				<div className='text-[11px] text-color-secondary truncate tabular-nums'>
					Episode {episode.episode}
					{formattedDate ? ` • ${formattedDate}` : ""}
				</div>
			</div>
		</button>
	);
};

export default SidebarEpisodeCard;
