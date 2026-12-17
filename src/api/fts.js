/**
 * Safe FTS5 query builders for Cloudflare D1.
 *
 * Extracts Unicode letter/digit tokens and wraps each in double quotes so
 * FTS5 operators (NOT, OR, AND, NEAR, *, ^, -, :, parentheses, quotes) in
 * user input can never cause syntax errors or unintended query parsing.
 */

const TOKEN_RE = /[\p{L}\p{N}]+/gu;

export function tokenizeQuery(raw) {
	if (typeof raw !== "string") return [];
	const matches = raw.match(TOKEN_RE);
	if (!matches) return [];
	// Cap token count to keep SQLite FTS5 query planning fast & bounded
	return matches.slice(0, 12);
}

/**
 * Builds an FTS5 MATCH expression for full-text title search.
 * Defaults to OR (matching MongoDB Atlas Search behavior; BM25 naturally ranks
 * titles matching more/all query terms higher).
 */
export function buildSearchMatch(raw, mode = "OR") {
	const tokens = tokenizeQuery(raw);
	if (tokens.length === 0) return null;
	const quoted = tokens.map((t) => `"${t}"`);
	if (quoted.length === 1) return quoted[0];
	return mode === "AND" ? quoted.join(" ") : quoted.join(" OR ");
}

/**
 * Builds an FTS5 MATCH expression for title autocomplete.
 * Requires at least minLength alphanumeric characters in total.
 * Earlier words are exact quoted tokens; the final word uses FTS5 prefix `*`.
 */
export function buildAutocompleteMatch(raw, minLength = 2) {
	const tokens = tokenizeQuery(raw);
	if (tokens.length === 0) return null;
	const totalChars = tokens.reduce((sum, t) => sum + t.length, 0);
	if (totalChars < minLength) return null;

	const parts = tokens.map((t, idx) =>
		idx === tokens.length - 1 ? `"${t}"*` : `"${t}"`,
	);
	return parts.join(" ");
}
