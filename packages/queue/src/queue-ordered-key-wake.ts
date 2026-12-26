import type { PgBoss } from "pg-boss";

// The channel pg-boss's Workers listen on for the schema `queue`.
const channelSql =
	"'pgboss_' || left(encode(sha224('queue'::bytea), 'hex'), 24)";

/**
 * Tells every Worker to look at the queue `name` again when a job of `key` waits there. A new job
 * does that by itself; a key that becomes free does not, and its next job would wait for a poll.
 */
export const queueOrderedKeyWake = async (
	boss: PgBoss,
	{ key, name }: { key: string; name: string },
): Promise<void> => {
	await boss.getDb().executeSql(
		`SELECT pg_notify(${channelSql}, $1) WHERE EXISTS (
			SELECT 1 FROM queue.job
			WHERE name = $1 AND singleton_key = $2 AND state < 'active'
		)`,
		[name, key],
	);
};
