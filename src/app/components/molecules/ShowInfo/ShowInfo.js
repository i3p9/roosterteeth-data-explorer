import { memo, useState } from "react";
import { makeTitle } from "@/data/utils/utils";
import styles from "./ShowInfo.module.css";

const ShowInfo = ({ show }) => {
	const { uuid, attributes } = show;
	const { title, published_at, season_count, category, summary } = attributes;
	const [logoFailed, setLogoFailed] = useState(false);
	const year = published_at?.slice(0, 4);
	const seasonText = `${season_count} ${season_count === 1 ? "Season" : "Seasons"}`;

	return (
		<section className={styles.hero} aria-label={`${title} overview`}>
			<img
				src={`https://cdn.rtarchive.xyz/shows/${uuid}/cover_1000.webp`}
				alt=''
				fetchPriority='high'
				className={`absolute inset-0 w-full h-full ${styles.artwork}`}
			/>
			<div className={styles.fade} />
			<div className={`container mx-auto px-2 md:px-3 ${styles.content}`}>
				<div className={styles.details}>
					<h1 className={styles.logo}>
						{logoFailed ? title : (
							<img
								src={`https://cdn.rtarchive.xyz/shows/${uuid}/logo.png_400.webp`}
								alt={title}
								fetchPriority='high'
								className={`absolute inset-0 w-full h-full ${styles.logoImage}`}
								onError={() => setLogoFailed(true)}
							/>
						)}
					</h1>
					<p className={styles.metadata}>
						{year && <><span>{year}</span><span aria-hidden='true'>·</span></>}
						<span>{seasonText}</span>
						<span aria-hidden='true'>·</span>
						<span>{makeTitle(category || "Episodic")}</span>
					</p>
					<p className={styles.summary}>{summary}</p>
				</div>
			</div>
		</section>
	);
};

export default memo(ShowInfo);
