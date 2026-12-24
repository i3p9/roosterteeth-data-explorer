import React, { useMemo, useState } from "react";
import { useParams, Link } from "react-router";
import { LuSearch, LuX, LuArrowUpDown } from "react-icons/lu";
import NavBar from "../../../components/molecules/NavBar/NavBar";
import EpisodeCard from "../../components/EpisodeCard";
import { findShowBySlug } from "../../utils/episodeUtils";
import { getProperShowName } from "../../data/utils";

const ShowPage = () => {
	const params = useParams();
	const showData = findShowBySlug(params.show_slug);
	const [query, setQuery] = useState("");
	const [newestFirst, setNewestFirst] = useState(false);

	const show = showData?.[0];
	const episodes = show?.episodes || [];

	const visibleEpisodes = useMemo(() => {
		const trimmed = query.trim().toLowerCase();
		const terms = trimmed ? trimmed.split(/\s+/) : [];
		const filtered = terms.length
			? episodes.filter((ep) => {
					const hay = [
						ep.title,
						ep.air_date !== "N/A" ? ep.air_date : "",
						...(ep.games || []),
						`episode ${ep.episode}`,
					]
						.join(" ")
						.toLowerCase();
					return terms.every((t) => hay.includes(t));
			  })
			: episodes;

		return newestFirst ? [...filtered].reverse() : filtered;
	}, [episodes, query, newestFirst]);

	if (!show) {
		return (
			<>
				<NavBar title='Inside Gaming' previousLink='/inside-gaming' />
				<div className='container mx-auto px-4 py-12 text-center'>
					<h1 className='text-2xl font-bold text-color-primary mb-3'>
						Show Not Found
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

	const isFiltering = query.trim().length > 0;

	return (
		<>
			<NavBar title='Inside Gaming' previousLink='/inside-gaming' />
			<div className='container mx-auto px-4 py-6'>
				<div className='flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6'>
					<div>
						<h1 className='text-2xl sm:text-3xl font-bold text-color-primary tracking-tight'>
							{getProperShowName(show.show_slug)}
						</h1>
						<p className='text-sm text-color-secondary mt-1 tabular-nums'>
							{isFiltering
								? `${visibleEpisodes.length} of ${episodes.length} episodes`
								: `${episodes.length} episodes`}
						</p>
					</div>

					<div className='flex flex-col sm:flex-row items-stretch sm:items-center gap-2'>
						<div className='relative w-full sm:w-64'>
							<LuSearch className='w-4 h-4 text-color-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none' />
							<input
								type='search'
								value={query}
								onChange={(e) => setQuery(e.target.value)}
								placeholder='Filter episodes or games...'
								aria-label={`Filter ${getProperShowName(show.show_slug)} episodes`}
								className='w-full bg-color-primary border border-color-secondary rounded-lg pl-9 pr-8 py-2 text-sm text-color-primary placeholder:text-zinc-500 dark:placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-500 dark:focus:ring-zinc-300'
							/>
							{isFiltering && (
								<button
									type='button'
									onClick={() => setQuery("")}
									aria-label='Clear filter'
									className='absolute right-2.5 top-1/2 -translate-y-1/2 text-color-secondary hover:text-color-primary p-0.5 rounded'
								>
									<LuX className='w-4 h-4' />
								</button>
							)}
						</div>

						<button
							type='button'
							onClick={() => setNewestFirst((prev) => !prev)}
							className='inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-color-primary border border-color-secondary text-color-primary hover:bg-color-secondary transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500'
						>
							<LuArrowUpDown className='w-3.5 h-3.5 text-color-secondary' />
							{newestFirst ? "Newest first" : "Oldest first"}
						</button>
					</div>
				</div>

				{visibleEpisodes.length > 0 ? (
					<div className='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3'>
						{visibleEpisodes.map((episode) => (
							<EpisodeCard key={episode.id} episode={episode} />
						))}
					</div>
				) : (
					<div className='bg-color-primary border border-color-secondary rounded-lg p-8 text-center'>
						<p className='text-sm text-color-secondary mb-3'>
							No episodes matched &ldquo;{query.trim()}&rdquo;.
						</p>
						<button
							type='button'
							onClick={() => setQuery("")}
							className='px-3 py-1.5 rounded-md text-xs font-medium button-primary'
						>
							Reset filter
						</button>
					</div>
				)}
			</div>
		</>
	);
};

export default ShowPage;
