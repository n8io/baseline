import pg from "pg";

// Drops every database the run made, a few at a time over one small pool, so they share Postgres's
// checkpoints without a connection per database (a run makes more databases than max_connections).
const dropConcurrency = 8;

export const integrationDatabasesDrop = async (
	databaseUrl: string,
	runId: string,
): Promise<void> => {
	const pgPool = new pg.Pool({
		connectionString: databaseUrl,
		max: dropConcurrency,
	});
	try {
		const { rows } = await pgPool.query<{ datname: string }>(
			"SELECT datname FROM pg_database WHERE starts_with(datname, $1)",
			[`test_${runId}_`],
		);
		const queue = rows.map(({ datname }) => datname);
		await Promise.all(
			Array.from({ length: dropConcurrency }, async () => {
				for (let datname = queue.shift(); datname !== undefined; ) {
					await pgPool.query(
						`DROP DATABASE IF EXISTS ${pg.escapeIdentifier(datname)} WITH (FORCE)`,
					);
					datname = queue.shift();
				}
			}),
		);
	} finally {
		await pgPool.end();
	}
};
