import React, { useEffect, useState } from "react";
import { IoChevronDown } from "react-icons/io5";
import { Comment } from "./Comment";
import { fetchArchivedComments } from "@/lib/archiveCdn";

const PAGE_SIZE = 20;

const CommentSection = ({ videoId, commentsCount }) => {
	const [isOpen, setIsOpen] = useState(false);
	const [allComments, setAllComments] = useState(null);
	const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
	const [loading, setLoading] = useState(false);

	// Reset on video change; do not fetch until user opens archived comments.
	useEffect(() => {
		setIsOpen(false);
		setAllComments(null);
		setVisibleCount(PAGE_SIZE);
		setLoading(false);
	}, [videoId]);

	const handleToggle = async () => {
		const nextOpen = !isOpen;
		setIsOpen(nextOpen);

		if (nextOpen && allComments === null && videoId && commentsCount) {
			setLoading(true);
			try {
				const data = await fetchArchivedComments(videoId);
				setAllComments(data.comments || []);
			} catch (error) {
				console.error("Failed to load archived comments:", error);
				setAllComments([]);
			} finally {
				setLoading(false);
			}
		}
	};

	if (!commentsCount) {
		return (
			<div className='p-2 mt-4 flex items-center justify-center'>
				<h2 className='text-lg font-bold mb-4 text-color-primary'>
					No comments available :(
				</h2>
			</div>
		);
	}

	const comments = allComments || [];
	const displayed = comments.slice(0, visibleCount);

	return (
		<div className='mt-4 text-color-primary'>
			<button
				type='button'
				className='bg-color-primary rounded-lg p-4 text-left w-full flex items-center justify-between'
				onClick={handleToggle}
			>
				<div className='flex flex-col flex-grow'>
					<h2 className='text-base font-semibold'>
						{commentsCount} archived comments on roosterteeth.com
					</h2>
					<p className='text-sm text-color-secondary'>
						{isOpen
							? commentsCount > 100
								? "Showing latest 100 archived comments"
								: "Click to hide"
							: "Click to load archived comments"}
					</p>
				</div>
				<IoChevronDown
					size={24}
					className={`transition-transform duration-300 ${
						isOpen ? "rotate-180" : "rotate-0"
					}`}
				/>
			</button>

			{isOpen && (
				<div className='p-2 mt-4'>
					{loading && (
						<p className='mt-2 text-color-secondary'>
							Loading archived comments...
						</p>
					)}
					{!loading && comments.length === 0 && (
						<p className='mt-2 text-color-secondary'>
							No archived comments found for this episode.
						</p>
					)}
					{!loading && displayed.length > 0 && (
						<>
							<div className='mt-4'>
								{displayed.map((comment) => (
									<Comment key={comment.comment_id} comment={comment} />
								))}
							</div>
							{visibleCount < comments.length && (
								<button
									type='button'
									onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
									className='p-2 border-2 border-color-primary text-color-primary bg-color-secondary bg-color-hover rounded-lg'
								>
									Load more comments ({comments.length - visibleCount} remaining)
								</button>
							)}
						</>
					)}
				</div>
			)}
		</div>
	);
};

export default CommentSection;
