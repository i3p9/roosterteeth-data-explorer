import React, { useMemo, useState } from "react";
import { Link } from "react-router";
import { LuSearch, LuX } from "react-icons/lu";
import NavBar from "../components/molecules/NavBar/NavBar";
import compressedMaster from "./data/compressed_master.json";
import { getProperShowName } from "./data/utils";
import { searchInsideGamingEpisodes } from "./utils/episodeUtils";
import ShowSection from "./components/ShowSection";
import EpisodeCard from "./components/EpisodeCard";
import WhatIsThis from "./components/WhatIsThis";

const TOTAL_EPISODES = compressedMaster.reduce(
	(sum, showArray) => sum + (showArray[0]?.episodes?.length || 0),
	0
);

const InsideGaming = () => {
	const [query, setQuery] = useState("");
	const searchResults = useMemo(
		() => searchInsideGamingEpisodes(query),
		[query]
	);
	const isSearching = query.trim().length > 0;

	return (
		<>
			<NavBar title='Inside Gaming' renderHome />
			<div className='container mx-auto px-4 py-6'>
				<div className='flex flex-col md:flex-row md:items-end justify-between gap-4 mb-5'>
					<div>
						<h1 className='text-2xl sm:text-3xl font-bold text-color-primary tracking-tight'>
							Inside Gaming Archive
						</h1>
						<p className='text-sm text-color-secondary mt-1 tabular-nums'>
							{compressedMaster.length} shows • {TOTAL_EPISODES} videos
						</p>
					</div>

					<div className='relative w-full md:w-80'>
						<LuSearch className='w-4 h-4 text-color-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none' />
						<input
							type='search'
							value={query}
							onChange={(e) => setQuery(e.target.value)}
							placeholder='Search videos, games, or dates...'
							aria-label='Search Inside Gaming videos'
							className='w-full bg-color-primary border border-color-secondary rounded-lg pl-9 pr-8 py-2 text-sm text-color-primary placeholder:text-zinc-500 dark:placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-500 dark:focus:ring-zinc-300'
						/>
						{isSearching && (
							<button
								type='button'
								onClick={() => setQuery("")}
								aria-label='Clear search'
								className='absolute right-2.5 top-1/2 -translate-y-1/2 text-color-secondary hover:text-color-primary p-0.5 rounded'
							>
								<LuX className='w-4 h-4' />
							</button>
						)}
					</div>
				</div>

				<WhatIsThis />

				{/* Quick show jump list */}
				{!isSearching && (
					<nav
						aria-label='Shows'
						className='flex overflow-x-auto sm:flex-wrap gap-1.5 mb-7 pb-1 sm:pb-0 -mx-4 px-4 sm:mx-0 sm:px-0'
					>
						{compressedMaster.map((showArray) => {
							const show = showArray[0];
							return (
								<Link
									key={show.show_slug}
									to={`/inside-gaming/show/${show.show_slug}`}
									className='shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-color-primary border border-zinc-300/80 dark:border-zinc-700/70 text-color-primary hover:bg-color-secondary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500'
								>
									<span>{getProperShowName(show.show_slug)}</span>
									<span className='text-color-secondary tabular-nums'>
										{show.episodes.length}
									</span>
								</Link>
							);
						})}
					</nav>
				)}

				{isSearching ? (
					<section>
						<div className='flex items-baseline justify-between gap-4 mb-4'>
							<h2 className='text-lg font-semibold text-color-primary'>
								Results for &ldquo;{query.trim()}&rdquo;
							</h2>
							<span className='text-sm text-color-secondary tabular-nums'>
								{searchResults.length}{" "}
								{searchResults.length === 1 ? "video" : "videos"}
							</span>
						</div>

						{searchResults.length > 0 ? (
							<div className='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3'>
								{searchResults.map(({ episode, show }) => (
									<EpisodeCard
										key={episode.id}
										episode={episode}
										showLabel={getProperShowName(show.show_slug)}
									/>
								))}
							</div>
						) : (
							<div className='bg-color-primary border border-color-secondary rounded-lg p-8 text-center'>
								<p className='text-sm text-color-secondary mb-3'>
									No videos matched &ldquo;{query.trim()}&rdquo;.
								</p>
								<button
									type='button'
									onClick={() => setQuery("")}
									className='px-3 py-1.5 rounded-md text-xs font-medium button-primary'
								>
									Clear search
								</button>
							</div>
						)}
					</section>
				) : (
					compressedMaster.map((showArray) => (
						<ShowSection
							key={showArray[0].show_slug}
							show={showArray[0]}
						/>
					))
				)}
			</div>
		</>
	);
};

export default InsideGaming;
