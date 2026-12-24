import React from "react";
import { Link } from "react-router";
import { LuArrowRight } from "react-icons/lu";
import EpisodeCard from "./EpisodeCard";
import { getProperShowName } from "../data/utils";

const ShowSection = ({ show, maxEpisodes = 5 }) => {
	const episodesToShow = show.episodes.slice(0, maxEpisodes);

	return (
		<section className='mb-10 last:mb-0'>
			<div className='flex items-baseline justify-between gap-4 mb-3'>
				<div className='flex items-baseline gap-2.5 min-w-0'>
					<h2 className='text-lg sm:text-xl font-semibold text-color-primary truncate'>
						<Link
							to={`/inside-gaming/show/${show.show_slug}`}
							className='hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500 rounded'
						>
							{getProperShowName(show.show_slug)}
						</Link>
					</h2>
					<span className='text-xs sm:text-sm text-color-secondary tabular-nums shrink-0'>
						{show.episodes.length}
					</span>
				</div>
				<Link
					to={`/inside-gaming/show/${show.show_slug}`}
					className='inline-flex items-center gap-1 text-xs sm:text-sm font-medium text-color-secondary hover:text-color-primary transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500 rounded px-1 py-0.5'
				>
					See all
					<LuArrowRight className='w-3.5 h-3.5' />
				</Link>
			</div>

			<div className='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3'>
				{episodesToShow.map((episode) => (
					<EpisodeCard key={episode.id} episode={episode} />
				))}
			</div>
		</section>
	);
};

export default ShowSection;
