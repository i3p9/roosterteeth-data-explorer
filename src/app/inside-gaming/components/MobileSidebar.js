import React, { useState } from "react";
import { LuChevronDown } from "react-icons/lu";
import SidebarEpisodeCard from "./SidebarEpisodeCard";
import { getProperShowName } from "../data/utils";

const MobileSidebar = ({ currentShow, currentEpisode, handleEpisodeClick }) => {
	const [isOpen, setIsOpen] = useState(false);

	return (
		<div className='text-color-primary border border-color-secondary rounded-lg overflow-hidden bg-color-primary'>
			<button
				type='button'
				aria-expanded={isOpen}
				className='bg-color-secondary px-3.5 py-3 w-full flex items-center justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-zinc-500'
				onClick={() => setIsOpen(!isOpen)}
			>
				<div className='flex flex-col text-left min-w-0'>
					<h2 className='text-sm font-semibold truncate'>
						{getProperShowName(currentShow.show_slug)}
					</h2>
					<p className='text-xs text-color-secondary tabular-nums'>
						Episode {currentEpisode.episode} of {currentShow.episodes.length}
					</p>
				</div>
				<LuChevronDown
					className={`w-4 h-4 shrink-0 text-color-secondary transition-transform duration-200 ${
						isOpen ? "rotate-180" : ""
					}`}
				/>
			</button>

			{isOpen && (
				<div className='max-h-96 overflow-y-auto p-1.5 space-y-1'>
					{currentShow.episodes.map((episode) => (
						<SidebarEpisodeCard
							key={episode.id}
							episode={episode}
							isActive={episode.id === currentEpisode.id}
							onClick={() => {
								handleEpisodeClick(episode);
								setIsOpen(false);
							}}
						/>
					))}
				</div>
			)}
		</div>
	);
};

export default MobileSidebar;
