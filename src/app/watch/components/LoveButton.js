import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion, useAnimationControls } from "framer-motion";

const FILL_STEPS = 5;
const FLUSH_DEBOUNCE_MS = 550;
// Area-balanced vertical liquid offsets (y=42 empty -> y=3.5 full) so each click
// fills a visually even share of the heart and step 3 cleanly clears the eyes.
const LIQUID_Y_STOPS = [42, 28.5, 22.5, 16.5, 11.5, 3.5];

const BURST_COLORS = ["#ff2a85", "#ff5fa2", "#ff0055", "#ff9ec7", "#ffd166", "#ff6b6b"];

const HEART_PATH =
	"M24 41.2C22.4 40 5 28.1 5 16.5C5 9.8 10.2 5 16.2 5C19.8 5 22.8 6.8 24 9.5C25.2 6.8 28.2 5 31.8 5C37.8 5 43 9.8 43 16.5C43 28.1 25.6 40 24 41.2Z";

function createBurstParticles(count, isBigBurst) {
	const now = Date.now();
	return Array.from({ length: count }, (_, idx) => {
		const baseAngle = isBigBurst
			? (idx / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35
			: -Math.PI / 2 + (Math.random() - 0.5) * 1.4;
		const distance = isBigBurst ? 32 + Math.random() * 24 : 20 + Math.random() * 14;
		return {
			id: `${now}-${idx}-${Math.random()}`,
			x: Math.cos(baseAngle) * distance,
			y: Math.sin(baseAngle) * distance - (isBigBurst ? 4 : 8),
			scale: isBigBurst ? 0.7 + Math.random() * 0.65 : 0.65 + Math.random() * 0.35,
			rotate: (Math.random() - 0.5) * 60,
			color: BURST_COLORS[idx % BURST_COLORS.length],
			isHeart: isBigBurst ? idx % 2 === 0 : true,
		};
	});
}

const LoveButton = ({ videoId }) => {
	const uid = useId().replaceAll(":", "");
	const heartControls = useAnimationControls();
	const [likes, setLikes] = useState(null);
	const [fillStep, setFillStep] = useState(0);
	const [isBursting, setIsBursting] = useState(false);
	const [particles, setParticles] = useState([]);

	const boopTickRef = useRef(0);
	const pendingDeltaRef = useRef(0);
	const flushTimerRef = useRef(null);
	const resetTimerRef = useRef(null);
	const videoIdRef = useRef(videoId);
	videoIdRef.current = videoId;

	const flushPending = useCallback(async (targetVideoId) => {
		const delta = pendingDeltaRef.current;
		if (!targetVideoId || delta <= 0) return;
		pendingDeltaRef.current = 0;

		try {
			const res = await fetch("/api/v1/love", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ video_id: targetVideoId, delta }),
				keepalive: true,
			});
			if (res.ok) {
				const data = await res.json();
				if (
					videoIdRef.current === targetVideoId &&
					typeof data?.likes === "number"
				) {
					setLikes((prev) =>
						Math.max(data.likes + pendingDeltaRef.current, prev ?? 0),
					);
				}
			}
		} catch (error) {
			console.error("Failed to persist love count:", error);
		}
	}, []);

	// Load initial count when episode changes & flush any unsent clicks from prior episode
	useEffect(() => {
		if (!videoId) return;
		let cancelled = false;
		setLikes(null);
		setFillStep(0);
		setIsBursting(false);
		setParticles([]);

		fetch(`/api/v1/love?video_id=${encodeURIComponent(videoId)}`)
			.then((res) => (res.ok ? res.json() : null))
			.then((data) => {
				if (!cancelled && typeof data?.likes === "number") {
					setLikes(data.likes + pendingDeltaRef.current);
				}
			})
			.catch(() => {
				if (!cancelled) setLikes(0);
			});

		return () => {
			cancelled = true;
			clearTimeout(flushTimerRef.current);
			clearTimeout(resetTimerRef.current);
			flushPending(videoId);
		};
	}, [videoId, flushPending]);

	const handleLoveClick = () => {
		if (!videoId) return;

		// Optimistically bump total counter & debounce D1 write
		setLikes((prev) => (prev ?? 0) + 1);
		pendingDeltaRef.current += 1;
		boopTickRef.current += 1;
		const tilt = boopTickRef.current % 2 === 0 ? -7 : 7;

		clearTimeout(flushTimerRef.current);
		if (pendingDeltaRef.current >= 10) {
			flushPending(videoId);
		} else {
			flushTimerRef.current = setTimeout(
				() => flushPending(videoId),
				FLUSH_DEBOUNCE_MS,
			);
		}

		// Advance fill-up level; burst at 100% and reset so visitors can keep clicking!
		clearTimeout(resetTimerRef.current);
		const nextStep = isBursting ? 1 : fillStep + 1;

		if (nextStep >= FILL_STEPS) {
			setFillStep(FILL_STEPS);
			setIsBursting(true);
			const burst = createBurstParticles(12, true);
			setParticles((prev) => [...prev.slice(-10), ...burst]);
			heartControls.start({
				scale: [1, 1.28, 0.94, 1.06, 1],
				rotate: [0, -10, 10, -4, 0],
				transition: { duration: 0.42, ease: "easeOut" },
			});

			resetTimerRef.current = setTimeout(() => {
				setIsBursting(false);
				setFillStep(0);
			}, 750);
		} else {
			setIsBursting(false);
			setFillStep(nextStep);
			const sparks = createBurstParticles(3, false);
			setParticles((prev) => [...prev.slice(-12), ...sparks]);
			heartControls.start({
				scale: [1, 1.16, 1],
				rotate: [0, tilt, 0],
				transition: { duration: 0.28, ease: "easeOut" },
			});
		}
	};

	const clampedStep = Math.max(0, Math.min(FILL_STEPS, fillStep));
	const liquidY = LIQUID_Y_STOPS[clampedStep];
	const isActive = fillStep > 0 || isBursting;

	return (
		<button
			type='button'
			onClick={handleLoveClick}
			aria-label={`Love this video${likes !== null ? ` (${likes.toLocaleString()} likes)` : ""}`}
			className='group relative inline-flex items-center justify-center gap-2 h-12 px-3.5 rounded-md bg-color-primary hover:bg-color-secondary transition-colors select-none cursor-pointer outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-500 [-webkit-tap-highlight-color:transparent]'
		>
			<span className='relative inline-flex items-center justify-center w-8 h-8 transition-transform duration-150 ease-out group-hover:scale-110 group-active:scale-90'>
				{/* Particle burst layer */}
				<span
					className='pointer-events-none absolute inset-0 flex items-center justify-center overflow-visible'
					aria-hidden='true'
				>
					<AnimatePresence>
						{particles.map((p) => (
							<motion.span
								key={p.id}
								initial={{ x: 0, y: 0, scale: 0, opacity: 1, rotate: 0 }}
								animate={{
									x: p.x,
									y: p.y,
									scale: p.scale,
									opacity: 0,
									rotate: p.rotate,
								}}
								exit={{ opacity: 0 }}
								transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
								onAnimationComplete={() =>
									setParticles((prev) => prev.filter((item) => item.id !== p.id))
								}
								className='absolute'
							>
								{p.isHeart ? (
									<svg
										width='12'
										height='12'
										viewBox='0 0 24 24'
										fill={p.color}
										focusable='false'
										aria-hidden='true'
									>
										<path d='M12 21s-7-4.5-9.5-9C.8 8.7 2.8 5 6.5 5c2 0 3.7 1.1 5.5 3.1C13.8 6.1 15.5 5 17.5 5 21.2 5 23.2 8.7 21.5 12 19 16.5 12 21 12 21z' />
									</svg>
								) : (
									<span
										className='block w-2 h-2 rounded-full'
										style={{ backgroundColor: p.color }}
									/>
								)}
							</motion.span>
						))}
					</AnimatePresence>
				</span>

				{/* Burst ring */}
				<AnimatePresence>
					{isBursting && (
						<motion.span
							initial={{ scale: 0.5, opacity: 0.9 }}
							animate={{ scale: 1.9, opacity: 0 }}
							exit={{ opacity: 0 }}
							transition={{ duration: 0.55, ease: "easeOut" }}
							className='pointer-events-none absolute inset-0 rounded-full border-2 border-pink-500'
						/>
					)}
				</AnimatePresence>

				{/* Heart SVG with animated liquid fill & expressive kawaii face */}
				<motion.svg
					width='32'
					height='32'
					viewBox='0 0 48 48'
					className='overflow-visible pointer-events-none'
					focusable='false'
					aria-hidden='true'
					animate={heartControls}
				>
					<defs>
						<clipPath id={`heart-clip-${uid}`}>
							<path d={HEART_PATH} />
						</clipPath>
						<linearGradient
							id={`heart-grad-${uid}`}
							x1='0%'
							y1='0%'
							x2='0%'
							y2='100%'
						>
							<stop offset='0%' stopColor='#ff3ea5' />
							<stop offset='55%' stopColor='#ff1478' />
							<stop offset='100%' stopColor='#e1004d' />
						</linearGradient>
					</defs>

					{/* Soft empty heart base with clear contrast on both idle and hover backgrounds */}
					<path
						d={HEART_PATH}
						className='fill-zinc-300/80 dark:fill-zinc-900/65'
					/>

					{/* Rising pink liquid fill */}
					<g clipPath={`url(#heart-clip-${uid})`}>
						<motion.g
							initial={false}
							animate={{ y: liquidY }}
							transition={{ type: "spring", stiffness: 260, damping: 22 }}
						>
							<path
								d='M0 1 Q12 2.2 24 1 Q36 2.2 48 1 L48 52 L0 52 Z'
								fill={`url(#heart-grad-${uid})`}
							/>
						</motion.g>

						{/* Glossy highlights like Josh Comeau's heart */}
						<path
							d='M11 14.5 C11.5 11.2 14.2 9.2 17.5 9.4'
							stroke='rgba(255,255,255,0.65)'
							strokeWidth='2.6'
							strokeLinecap='round'
							fill='none'
						/>
						<path
							d='M31 9.4 C33.5 9.4 35.6 10.8 36.4 12.8'
							stroke='rgba(255,255,255,0.45)'
							strokeWidth='2.2'
							strokeLinecap='round'
							fill='none'
						/>
					</g>

					{/* Heart outline */}
					<path
						d={HEART_PATH}
						fill='none'
						stroke={isActive ? "#ff1478" : "currentColor"}
						strokeWidth={isActive ? "1.8" : "2.2"}
						strokeLinejoin='round'
						className={isActive ? "" : "text-zinc-500 dark:text-zinc-400"}
					/>

					{/* Kawaii face pops in cleanly once the pink fill covers the eyes */}
					<AnimatePresence>
						{fillStep >= 3 && (
							<motion.g
								key='kawaii-face'
								initial={{ opacity: 0, scale: 0.7 }}
								animate={{ opacity: 1, scale: 1 }}
								exit={{ opacity: 0, scale: 0.7 }}
								transition={{ duration: 0.18 }}
								style={{ transformOrigin: "24px 26px" }}
							>
								{/* Happy arched eyes ^ ^ */}
								<path
									d='M14.5 23.2 Q16.8 20 19.1 23.2'
									stroke='#2b0718'
									strokeWidth='2.2'
									strokeLinecap='round'
									fill='none'
								/>
								<path
									d='M28.9 23.2 Q31.2 20 33.5 23.2'
									stroke='#2b0718'
									strokeWidth='2.2'
									strokeLinecap='round'
									fill='none'
								/>
								{/* Gentle smile at step 3, excited open mouth on higher fills / burst */}
								{fillStep >= 4 ? (
									<>
										<path
											d='M19.8 26.8 Q24 26 28.2 26.8 C28.2 31.4 26.3 33.4 24 33.4 C21.7 33.4 19.8 31.4 19.8 26.8 Z'
											fill='#5c0b24'
										/>
										<path
											d='M21.4 30.8 Q24 33.2 26.6 30.8 Q24 29.4 21.4 30.8 Z'
											fill='#ff7096'
										/>
									</>
								) : (
									<path
										d='M20.8 27.6 Q24 30.6 27.2 27.6'
										stroke='#2b0718'
										strokeWidth='2.1'
										strokeLinecap='round'
										fill='none'
									/>
								)}
							</motion.g>
						)}
					</AnimatePresence>
				</motion.svg>
			</span>

			<motion.span
				key={likes}
				initial={{ y: -3, opacity: 0.7 }}
				animate={{ y: 0, opacity: 1 }}
				transition={{ duration: 0.16 }}
				className={`font-mono font-bold text-base tabular-nums min-w-[1.25ch] text-center ${
					isActive || (likes ?? 0) > 0
						? "text-pink-600 dark:text-pink-400"
						: "text-color-secondary"
				}`}
			>
				{likes === null ? "…" : likes.toLocaleString()}
			</motion.span>
		</button>
	);
};

export default LoveButton;
