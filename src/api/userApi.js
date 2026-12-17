import { queryPostgres } from "../lib/postgres.js";
import { verifyJWT } from "../lib/auth.js";

/**
 * Registers subtitle proxy and low-priority live user endpoints on a Hono app.
 */
export function registerSecondaryRoutes(app) {
	// GET /api/v1/subtitle?url=https://archive.org/...
	app.get("/api/v1/subtitle", async (c) => {
		const rawUrl = c.req.query("url");
		if (!rawUrl) {
			return c.json({ error: "url parameter is required" }, 400);
		}

		let parsed;
		try {
			parsed = new URL(rawUrl);
		} catch {
			return c.json({ error: "only archive.org URLs are allowed" }, 403);
		}
		if (parsed.protocol !== "https:" || parsed.hostname !== "archive.org") {
			return c.json({ error: "only archive.org URLs are allowed" }, 403);
		}

		try {
			const response = await fetch(parsed.toString());
			if (!response.ok) {
				return c.json(
					{ error: "failed to fetch subtitle" },
					response.status,
				);
			}
			const text = await response.text();
			const isVtt = parsed.pathname.endsWith(".vtt");
			return new Response(text, {
				status: 200,
				headers: {
					"Content-Type": isVtt
						? "text/vtt; charset=utf-8"
						: "text/plain; charset=utf-8",
					"Cache-Control": "public, max-age=604800",
				},
			});
		} catch {
			return c.json({ error: "failed to fetch subtitle" }, 500);
		}
	});

	// GET /api/v1/like?user_id=...&video_id=...[&action=liked|unliked]
	app.get("/api/v1/like", async (c) => {
		const userId = c.req.query("user_id");
		const videoId = c.req.query("video_id");
		const action = c.req.query("action");

		if (!action && userId && videoId) {
			try {
				const result = await queryPostgres(
					`SELECT action_liked FROM liked_videos WHERE user_id = $1 AND video_id = $2 LIMIT 1`,
					[userId, videoId],
					c.env,
				);
				return c.json({
					isLiked:
						result.rows.length > 0 ? result.rows[0].action_liked : false,
				});
			} catch (error) {
				return c.text(error.message, 500);
			}
		}

		if (action && userId && videoId) {
			try {
				const result = await queryPostgres(
					`INSERT INTO liked_videos (video_id, user_id, action_liked)
					 VALUES ($1, $2, $3)
					 ON CONFLICT (video_id, user_id)
					 DO UPDATE SET action_liked = $3
					 RETURNING *`,
					[videoId, userId, action === "liked"],
					c.env,
				);
				if (result.rows.length > 0) {
					return c.json(result.rows[0]);
				}
			} catch (error) {
				return c.text(error.message, 500);
			}
		}

		return c.text("Bad Request: Missing required parameters", 400);
	});

	// GET /api/v1/liked-videos?userId=...
	app.get("/api/v1/liked-videos", async (c) => {
		const userId = c.req.query("userId");
		if (!userId) {
			return c.json({ error: "UserId is required" }, 400);
		}
		try {
			const result = await queryPostgres(
				"SELECT video_id FROM liked_videos WHERE user_id = $1 LIMIT 8",
				[userId],
				c.env,
			);
			return c.json({ likedIds: result.rows.map((r) => r.video_id) });
		} catch (error) {
			return c.json({ error: error.message }, 500);
		}
	});

	// GET /api/v1/new-comments?videoId=...&page=1&limit=10
	app.get("/api/v1/new-comments", async (c) => {
		const videoId = c.req.query("videoId");
		const page = parseInt(c.req.query("page") || "1", 10) || 1;
		const limit = parseInt(c.req.query("limit") || "10", 10) || 10;
		const offset = (page - 1) * limit;

		if (!videoId) {
			return c.json({ message: "Video ID is required" }, 400);
		}
		try {
			const [commentsResult, countResult] = await Promise.all([
				queryPostgres(
					`SELECT * FROM live_comments WHERE video_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
					[videoId, limit, offset],
					c.env,
				),
				queryPostgres(
					`SELECT COUNT(*) FROM live_comments WHERE video_id = $1`,
					[videoId],
					c.env,
				),
			]);
			const totalComments = parseInt(countResult.rows[0].count, 10);
			return c.json({
				comments: commentsResult.rows,
				metadata: {
					total_comments: totalComments,
					total_pages: Math.ceil(totalComments / limit),
					current_page: page,
					per_page: limit,
				},
			});
		} catch (error) {
			console.error(error);
			return c.json({ message: "Internal server error" }, 500);
		}
	});

	// POST /api/v1/new-comments
	app.post("/api/v1/new-comments", async (c) => {
		try {
			const authResult = await verifyJWT(c.req.raw, c.env);
			if (!authResult.success) {
				return c.json({ message: authResult.message }, authResult.status);
			}
			const { comment, video_id, user_id, user_name } = await c.req.json();
			if (!comment || !video_id || !user_id || !user_name) {
				return c.json(
					{
						message:
							"Missing required fields: comment, video_id, user_id, and user_name are required",
					},
					400,
				);
			}
			const result = await queryPostgres(
				`INSERT INTO live_comments (comment, video_id, user_id, user_name, liked_count)
				 VALUES ($1, $2, $3, $4, $5)
				 RETURNING *`,
				[comment, video_id, user_id, user_name, 0],
				c.env,
			);
			return c.json(
				{
					message: "Comment created successfully",
					comment: result.rows[0],
				},
				201,
			);
		} catch (error) {
			console.error(error);
			return c.json({ message: "Internal server error" }, 500);
		}
	});
}
