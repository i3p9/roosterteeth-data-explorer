import { Client } from "pg";

// Workers use request-scoped connections; accepts Cloudflare env or process.env.
export async function queryPostgres(query, values, env = process.env) {
	const client = new Client({
		user: env.PG_DB_USER,
		host: env.PG_DB_HOST,
		database: env.PG_DB_NAME,
		password: env.PG_DB_PASSWORD,
		port: env.PG_DB_PORT,
		connectionTimeoutMillis: 10000,
	});

	try {
		await client.connect();
		return await client.query(query, values);
	} finally {
		await client.end();
	}
}
