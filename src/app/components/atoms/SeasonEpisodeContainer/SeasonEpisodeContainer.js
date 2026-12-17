import React, { useEffect, useRef, useState } from "react";
import {
	makeTitle,
	formatSecondsToDuration,
} from "@/data/utils/utils";
import { Link } from "react-router";
import { prefetchEpisodeBySlug } from "@/lib/archiveCdn";
import styles from "./SeasonEpisodeContainer.module.css";
import { CloudAvailable, CloudUnavailable } from "../../svgs/Cloud";

const SeasonEpisodeContainer = (props) => {
	const { episode, minimal } = props;
	const episodeId = `${episode?.attributes.slug}`;

	const [imageLoaded, setImageLoaded] = useState(false);
	const imageRef = useRef();

	useEffect(() => {
		// A cached image can load before React attaches its onLoad handler.
		if (imageRef.current?.complete && imageRef.current.naturalWidth > 0) {
			setImageLoaded(true);
		}
	}, [episode?.uuid]);

	const handleImageLoad = () => {
		setImageLoaded(true);
	};

	let isUnavailable = false;
	if (episode?.archive?.status === "dark") {
		isUnavailable = true;
	}

	return (
		<>
			<div>
				<Link
					to={`/watch/${episodeId}`}
					onMouseEnter={() => prefetchEpisodeBySlug(episodeId)}
					onFocus={() => prefetchEpisodeBySlug(episodeId)}
				>
					<div
						className={`flex flex-col ${
							imageLoaded ? styles.loaded : styles.loading
						}`}
					>
						<div
							className={`relative aspect-video overflow-hidden rounded-lg object-cover-w-full mb-1`}
						>
							<img
								ref={imageRef}
								alt='thumbnail'
								className='aspect-video overflow-hidden rounded-lg object-cover-w-full'
								src={`https://cdn.rtarchive.xyz/thumbs_small_webp/${episode?.uuid}.webp`}
								width={400}
								onLoad={handleImageLoad}
							/>
							{episode.watchData?.watchedPercentage &&
								!isNaN(episode.watchData.watchedPercentage) && (
									<div className='absolute bottom-0 left-0 w-full h-1 bg-zinc-800'>
										<div
											className='h-full bg-red-600'
											style={{
												width: `${Math.min(
													Math.max(
														0,
														episode.watchData.watchedPercentage
													),
													100
												)}%`,
											}}
										></div>
									</div>
								)}
							<div className='absolute bottom-1 right-1 bg-zinc-900/90 text-white px-1 py-0.5 rounded-lg text-xs'>
								{formatSecondsToDuration(episode?.attributes?.length)}
							</div>
							<div className='absolute top-1 left-1 pl-1 text-lg'>
								{episode?.archive?.id &&
									!minimal &&
									(isUnavailable ? (
										<CloudUnavailable />
									) : (
										<CloudAvailable />
									))}
							</div>
							<div className='absolute bottom-0 left-0 right-0 top-0 h-full w-full overflow-hidden bg-[hsl(0,0%,98.4%,0.2)] bg-fixed opacity-0 transition duration-300 ease-in-out hover:opacity-100'></div>
						</div>
						<h1
							className={`${
								minimal
									? "font-semibold text-xs md:text-sm"
									: "font-semibold"
							} pb-0.5 text-color-primary line-clamp-2 mt-1.5`}
							title={episode?.attributes.title}
						>
							{episode?.attributes.title}
						</h1>
						<h2
							className={`${
								minimal ? "text-xs md:text-sm" : "text-sm"
							} text-color-secondary line-clamp-1`}
						>
							{makeTitle(episode?.attributes.channel_slug)} •{" "}
							{episode?.attributes.original_air_date.split("T")[0]}
						</h2>
					</div>
				</Link>
			</div>
		</>
	);
};

export default SeasonEpisodeContainer;
