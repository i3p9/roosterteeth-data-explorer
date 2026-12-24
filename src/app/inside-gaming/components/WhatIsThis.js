import { useState } from "react";
import { LuInfo, LuChevronDown } from "react-icons/lu";

const WhatIsThis = () => {
	const [isExpanded, setIsExpanded] = useState(false);

	return (
		<section className='bg-color-primary border border-color-secondary rounded-lg px-4 py-3 mb-6'>
			<div className='flex items-center justify-between gap-3'>
				<p className='text-sm font-medium text-color-primary flex items-center gap-2'>
					<LuInfo className='w-4 h-4 shrink-0 text-color-secondary' />
					About this archive
				</p>
				<button
					type='button'
					onClick={() => setIsExpanded(!isExpanded)}
					aria-expanded={isExpanded}
					className='md:hidden inline-flex items-center gap-1 text-xs font-medium text-color-secondary hover:text-color-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500 rounded px-1.5 py-1'
				>
					{isExpanded ? "Hide" : "Read more"}
					<LuChevronDown
						className={`w-3.5 h-3.5 transition-transform duration-200 ${
							isExpanded ? "rotate-180" : ""
						}`}
					/>
				</button>
			</div>
			<div
				className={`text-sm text-color-secondary leading-relaxed max-w-3xl overflow-hidden transition-all duration-200 ${
					isExpanded ? "max-h-96 opacity-100 mt-2" : "max-h-0 opacity-0"
				} md:max-h-none md:opacity-100 md:mt-1.5`}
			>
				<p>
					This is a collection of videos from the long gone Inside Gaming
					YouTube channel. I archived them back in 2018 when the channel was
					shut down. I didn&apos;t know a lot about the proper way of
					archiving things so the thumbnail, metadata and almost all info
					other then the video themselves are long gone. This page is mainly
					made for myself to browse the archive in a organized manner.
				</p>
			</div>
		</section>
	);
};

export default WhatIsThis;
