"use client";
import axios from "axios";
import React from "react";
import { useCallback } from "react";
import { useEffect } from "react";
import { useState } from "react";
import { Comment } from "./Comment";
import { useCurrentUser } from "@/app/hooks/UserContext";
import toast from "react-hot-toast";
import {
	AiFillHourglass,
	AiOutlineSend,
	AiOutlineUser,
} from "react-icons/ai";
import { IoChevronDown } from "react-icons/io5";

const CommentSectionContent = ({
	comments,
	commentMeta,
	currentUser,
	commentsLoading,
	newComment,
	isSubmitting,
	handleSubmitComment,
	setNewComment,
	handleLoadMore,
	displayName,
}) => (
	<div className='p-2 mt-4'>
		<form onSubmit={handleSubmitComment} className='mb-6'>
			<div className='flex flex-col gap-2 bg-color-secondary p-4 rounded-xl border-2 border-color-tertiary focus-within:border-color-primary transition-all duration-300'>
				{currentUser?.user && (
					<div className='flex items-center gap-2 text-sm'>
						<p>Commenting as:</p>
						<p className='inline-flex items-center gap-1 bg-color-primary p-0.5 border rounded-lg select-none'>
							<AiOutlineUser className='inline' />
							{displayName}
						</p>
					</div>
				)}
				<textarea
					value={newComment}
					onChange={(e) => setNewComment(e.target.value)}
					placeholder={`${
						currentUser?.user
							? "Add a comment..."
							: "Login to post comments"
					}`}
					className='w-full p-2 rounded-xl bg-transparent text-color-primary resize-none min-h-[50px] focus:outline-none'
					disabled={isSubmitting || !currentUser?.user}
				/>
				<div className='flex justify-end gap-2'>
					<button
						type='submit'
						disabled={
							isSubmitting || !newComment.trim() || !currentUser?.user
						}
						className='px-4 py-2 shadow-lg transition-all duration-300 text-color-primary bg-color-primary border-2 border-transparent rounded-xl disabled:opacity-50 flex items-center justify-center enabled:hover:scale-[0.98] enabled:hover:border-color-primary enabled:hover:cursor-pointer'
					>
						{isSubmitting ? (
							<span className='flex items-center gap-2'>
								Posting{" "}
								<AiFillHourglass className='ml-2 inline-block animate-spin' />
							</span>
						) : (
							<span className='flex items-center gap-2'>
								Post Comment{" "}
								<AiOutlineSend className='ml-2 inline-block' />
							</span>
						)}
					</button>
				</div>
			</div>
		</form>

		<p className='mt-2 text-color-secondary'>
			{commentsLoading && "Loading comments..."}
		</p>
		<div className='mt-4'>
			{comments.map((comment) => (
				<Comment key={comment.id} comment={comment} />
			))}
		</div>
		{commentMeta.current_page < commentMeta.total_pages && (
			<button
				onClick={handleLoadMore}
				disabled={commentsLoading}
				className='p-2 border-2 border-color-primary text-color-primary bg-color-secondary bg-color-hover rounded-lg'
			>
				{commentsLoading ? "Loading..." : "Load more comments"}
			</button>
		)}
	</div>
);

const UserCommentSection = ({ videoId }) => {
	const { currentUser, fetchCurrentUser, userToken } =
		useCurrentUser();
	const [comments, setComments] = useState([]);
	const [commentMeta, setCommentMeta] = useState({
		total_comments: 0,
		total_pages: 0,
		current_page: 1,
		per_page: 10,
	});
	const [commentsLoading, setCommentsLoading] = useState(false);
	const [newComment, setNewComment] = useState("");
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [isCommentsOpen, setIsCommentsOpen] = useState(false);

	const fetchComments = useCallback(
		async (page = 1) => {
			if (!videoId) return;
			setCommentsLoading(true);
			try {
				const response = await axios.get(
					`/api/v1/new-comments?videoId=${videoId}&page=${page}`
				);
				if (page === 1) {
					setComments(response.data.comments);
				} else {
					setComments((prev) => [...prev, ...response.data.comments]);
				}
				setCommentMeta(response.data.metadata);
			} catch (error) {
				console.error("Error fetching comments:", error);
			} finally {
				setCommentsLoading(false);
			}
		},
		[videoId]
	);

	const [hasLoaded, setHasLoaded] = useState(false);

	useEffect(() => {
		setIsCommentsOpen(false);
		setComments([]);
		setHasLoaded(false);
		setCommentMeta({
			total_comments: 0,
			total_pages: 0,
			current_page: 1,
			per_page: 10,
		});
	}, [videoId]);

	const handleToggleComments = () => {
		const nextOpen = !isCommentsOpen;
		setIsCommentsOpen(nextOpen);
		if (nextOpen && !hasLoaded && videoId) {
			if (!currentUser) {
				fetchCurrentUser();
			}
			setHasLoaded(true);
			fetchComments(1);
		}
	};

	const handleSubmitComment = async (e) => {
		e.preventDefault();
		if (!newComment.trim() || !currentUser) return;

		setIsSubmitting(true);
		try {
			const response = await axios.post(
				"/api/v1/new-comments",
				{
					video_id: videoId,
					user_id: currentUser?.user?.id,
					comment: newComment.trim(),
					user_name:
						currentUser?.user?.user_metadata?.display_name ||
						"John Doe",
				},
				{
					headers: {
						Authorization: `Bearer ${userToken}`,
					},
				}
			);

			// Add the new comment to the existing comments
			setComments((prevComments) => [
				response.data.comment,
				...prevComments,
			]);
			setCommentMeta((prev) => ({
				...prev,
				total_comments: prev.total_comments + 1,
			}));
			setNewComment(""); // Clear the input
			toast.success("Comment posted successfully!");
		} catch (error) {
			toast.error("Failed to post comment. Please try again.");
		} finally {
			setIsSubmitting(false);
		}
	};

	const handleLoadMore = () => {
		fetchComments(commentMeta.current_page + 1);
	};

	const displayName = currentUser?.user?.user_metadata?.display_name
		? currentUser?.user?.user_metadata?.display_name
		: "No display name set";

	return (
		<div className='mt-4 text-color-primary'>
			<button
				className='bg-color-primary rounded-lg p-4 text-left w-full flex items-center justify-between'
				onClick={handleToggleComments}
			>
				<div className='flex flex-col flex-grow'>
					<h2 className='text-base font-semibold'>
						{isCommentsOpen ? "Comments" : "rt-archive comments"}
					</h2>
					<p className='text-sm text-color-secondary'>
						{!hasLoaded
							? "Click to view or post comments"
							: !commentsLoading
							? `${commentMeta.total_comments} comments`
							: "loading comments"}
					</p>
				</div>
				<IoChevronDown
					size={24}
					className={`transition-transform duration-300 ${
						isCommentsOpen ? "rotate-180" : "rotate-0"
					}`}
				/>
			</button>

			<div
				className={`transition-all duration-300 ease-in-out overflow-hidden ${
					isCommentsOpen
						? "max-h-[2000px] opacity-100"
						: "max-h-0 opacity-0"
				}`}
			>
				<CommentSectionContent
					comments={comments}
					commentMeta={commentMeta}
					currentUser={currentUser}
					commentsLoading={commentsLoading}
					newComment={newComment}
					isSubmitting={isSubmitting}
					handleSubmitComment={handleSubmitComment}
					setNewComment={setNewComment}
					handleLoadMore={handleLoadMore}
					displayName={displayName}
				/>
			</div>
		</div>
	);
};

export default UserCommentSection;
