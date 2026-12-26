import pg from "pg";

// Drops databases a few at a time over one small pool, so they share Postgres's checkpoints without a
// connection per database (a run makes more databases than max_connections).
const dropConcurrency = 8;

const databasesDrop = async (
	databaseUrl: string,
	namesRead: (pgPool: pg.Pool) => Promise<string[]>,
): Promise<void> => {
	const pgPool = new pg.Pool({
		connectionString: databaseUrl,
		max: dropConcurrency,
	});
	try {
		const queue = await namesRead(pgPool);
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

const namesQuery = async (
	pgPool: pg.Pool,
	{ runId, where }: { runId: string; where: string },
): Promise<string[]> =>
	(
		await pgPool.query<{ datname: string }>(
			`SELECT datname FROM pg_database WHERE starts_with(datname, $1) AND ${where}`,
			[`test_${runId}_`],
		)
	).rows.map(({ datname }) => datname);

/** Drops every database the run made. */
export const integrationDatabasesDrop = (
	databaseUrl: string,
	runId: string,
): Promise<void> =>
	databasesDrop(databaseUrl, (pgPool) =>
		namesQuery(pgPool, { runId, where: "true" }),
	);

/** Drops the run's databases that tests have released, once there are `atLeast` of them. */
export const integrationDatabasesDropReleased = ({
	atLeast,
	databaseUrl,
	runId,
}: {
	atLeast: number;
	databaseUrl: string;
	runId: string;
}): Promise<void> =>
	databasesDrop(databaseUrl, async (pgPool) => {
		const names = await namesQuery(pgPool, {
			runId,
			where: "NOT datallowconn",
		});
		return names.length < atLeast ? [] : names;
	});
