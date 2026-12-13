import { ok } from "@n8io/baseline-result";
import type { PgBoss } from "pg-boss";
import { queueJobRun } from "./queue-job-run.ts";
import type { QueueSql } from "./queue-sql.ts";
import { queueWithDeadLetterCreate } from "./queue-with-dead-letter.ts";

/**
 * Which Consumer handled which Event. The Use case's transaction port inserts it beside its rows.
 */
export type Inbox = { consumer: string; eventId: string };

/** The Inbox table, which queueMigrate creates. */
export const queueInboxTableSql =
	"CREATE TABLE IF NOT EXISTS queue.inbox (consumer text NOT NULL, event_id text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (consumer, event_id))";

/** Makes the daily prune an index range scan; queueMigrate runs it outside a transaction. */
export const queueInboxIndexSql =
	"CREATE INDEX CONCURRENTLY IF NOT EXISTS inbox_created_at_idx ON queue.inbox (created_at)";

/** Rows one prune statement deletes at most, so each stays well under the pool's query timeout. */
const queueInboxPruneBatch = 10_000;

/**
 * Deletes inbox rows older than 30 days in batches of 10,000, each its own statement, until a
 * batch comes back short. Returns how many rows it deleted.
 */
export const queueInboxPrune = async (
	boss: Pick<PgBoss, "getDb">,
): Promise<number> => {
	let deleted = 0;
	for (;;) {
		const { rows } = await boss.getDb().executeSql(
			`WITH expired AS (SELECT ctid FROM queue.inbox WHERE created_at < now() - interval '30 days' LIMIT ${queueInboxPruneBatch})
			DELETE FROM queue.inbox WHERE ctid IN (SELECT ctid FROM expired) RETURNING 1`,
		);
		deleted += rows.length;
		if (rows.length < queueInboxPruneBatch) {
			return deleted;
		}
	}
};

/**
 * Records the event as handled in the caller's transaction. false = already handled: skip the work,
 * commit nothing else and return ok.
 */
export const queueInboxInsert = async (
	transaction: QueueSql,
	inbox: Inbox,
): Promise<boolean> => {
	const result = await transaction.query(
		"INSERT INTO queue.inbox (consumer, event_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
		[inbox.consumer, inbox.eventId],
	);
	return result.rowCount === 1;
};

/**
 * The Package's own Schedule; queueSchedulesSync never removes names in the `queue.` namespace.
 */
const queueInboxPruneName = "queue.inbox-prune";

/** Daily, in the Worker: deletes inbox rows older than 30 days. */
export const queueInboxPruneStart = async (boss: PgBoss): Promise<void> => {
	await queueWithDeadLetterCreate({
		boss,
		name: queueInboxPruneName,
		policy: "exclusive",
	});
	await boss.schedule(queueInboxPruneName, "0 4 * * *", null, {
		missed: "once",
		tz: "UTC",
	});
	await boss.work(queueInboxPruneName, async (jobs) => {
		for (const job of jobs) {
			await queueJobRun({
				queueName: queueInboxPruneName,
				job,
				work: async () => {
					await queueInboxPrune(boss);
					return ok(undefined);
				},
			});
		}
	});
};
