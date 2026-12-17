const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;

function getDbSession(db) {
	return typeof db?.withSession === "function"
		? db.withSession("first-unconstrained")
		: db;
}

/**
 * Registers the subtitle proxy and the whimsical anonymous /api/v1/love counter
 * backed by Cloudflare D1 (video_likes table).
 */
export function registerUtilityRoutes(app) {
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

	// GET /api/v1/love?video_id=...
	app.get("/api/v1/love", async (c) => {
		const videoId = c.req.query("video_id")?.trim();
		if (!videoId || !VIDEO_ID_RE.test(videoId)) {
			return c.json({ error: "Invalid video_id" }, 400);
		}

		const session = getDbSession(c.env.DB);
		const row = await session
			.prepare("SELECT likes FROM video_likes WHERE video_id = ? LIMIT 1")
			.bind(videoId)
			.first();

		return c.json(
			{ video_id: videoId, likes: row?.likes ?? 0 },
			200,
			{ "Cache-Control": "no-store" },
		);
	});

	// POST /api/v1/love { video_id, delta }
	app.post("/api/v1/love", async (c) => {
		let body;
		try {
			body = await c.req.json();
		} catch {
			return c.json({ error: "Invalid JSON body" }, 400);
		}

		const videoId = typeof body?.video_id === "string" ? body.video_id.trim() : "";
		if (!videoId || !VIDEO_ID_RE.test(videoId)) {
			return c.json({ error: "Invalid video_id" }, 400);
		}

		const rawDelta = Number.parseInt(String(body?.delta ?? 1), 10);
		const delta = Number.isFinite(rawDelta)
			? Math.max(1, Math.min(20, rawDelta))
			: 1;

		const row = await c.env.DB.prepare(
			`INSERT INTO video_likes (video_id, likes)
			 VALUES (?, ?)
			 ON CONFLICT(video_id) DO UPDATE SET likes = likes + excluded.likes
			 RETURNING likes`,
		)
			.bind(videoId, delta)
			.first();

		return c.json(
			{ video_id: videoId, likes: row?.likes ?? delta },
			200,
			{ "Cache-Control": "no-store" },
		);
	});
}
