import type { PgBoss } from "pg-boss";
import type { QueueBlockedKey } from "./queue.ts";
import { queueField } from "./queue-field.ts";
import { queueOrderedKeyWake } from "./queue-ordered-key-wake.ts";

/**
 * A Consumer's jobs wait in the queue `<queueName>.ordered`, which hands out the jobs of one key
 * strictly one after another, and that queue is subscribed to `<eventName>.ordered`.
 */
export const queueOrderedName = (name: string): string => `${name}.ordered`;

/** A key whose job failed for good, with the Events held back behind it. */
export type QueueOrderedBlocked = {
	consumer: string;
	deleteAt: Date;
	id: string;
	key: string;
	since: Date;
	waiting: number;
};

// The keys whose job failed for good, per Consumer. Such a job stays where it failed and holds back
// the later Events of its key until someone releases it (README, "Runbook: a blocked key"). `deleteAt` is
// when the queue's own deletion time runs out: its next sweep from then (pg-boss's maintenance, at
// most a day apart) deletes the job, so the key moves on without it. `waiting` counts the Events of
// the key held back behind it.
export const queueOrderedBlockedKeysRead = async (
	boss: PgBoss,
): Promise<readonly QueueOrderedBlocked[]> => {
	const { rows } = await boss
		.getDb()
		.executeSql(
			"SELECT j.id, j.name, j.singleton_key AS key, j.completed_on AS since, j.completed_on + j.deletion_seconds * interval '1s' AS delete_at, (SELECT count(*)::int FROM queue.job w WHERE w.name = j.name AND w.singleton_key = j.singleton_key AND w.state IN ('created', 'retry')) AS waiting FROM queue.job j WHERE j.policy = 'key_strict_fifo' AND j.state = 'failed' ORDER BY j.name, j.singleton_key",
		);
	const typed: {
		delete_at: Date;
		id: string;
		key: string;
		name: string;
		since: Date;
		waiting: number;
	}[] = rows;
	return typed.map((row) => ({
		consumer: row.name.slice(0, -".ordered".length),
		deleteAt: row.delete_at,
		id: row.id,
		key: row.key,
		since: row.since,
		waiting: row.waiting,
	}));
};

/** The keys held back by an Event that failed for good, as `Queue.blockedKeys()` returns them. */
export const queueOrderedBlockedKeysList = async (
	boss: PgBoss,
): Promise<readonly (QueueBlockedKey & { deleteAt: Date; since: Date })[]> =>
	(await queueOrderedBlockedKeysRead(boss)).map(
		({ consumer, deleteAt, key, since }) => ({
			consumer,
			deleteAt,
			key,
			since,
		}),
	);

// The failed Event that holds back `key` for `consumer` (its queueName), if there is one.
const queueOrderedBlockedEventId = async (
	boss: PgBoss,
	{ consumer, key }: QueueBlockedKey,
): Promise<string | undefined> => {
	const { rows } = await boss
		.getDb()
		.executeSql(
			"SELECT id FROM queue.job WHERE name = $1 AND singleton_key = $2 AND policy = 'key_strict_fifo' AND state = 'failed'",
			[queueOrderedName(consumer), key],
		);
	const [row]: { id: string }[] = rows;
	return row?.id;
};

// How many jobs a pg-boss command changed: its responses carry `affected`, which its types leave out.
const queueOrderedAffected = (response: unknown): number =>
	Number(queueField(response, "affected") ?? 0);

/**
 * Releases a blocked key by running its failed Event again. The Event keeps its place, so it runs
 * before the Events waiting behind it. false when the Consumer has no blocked Event for that key.
 */
export const queueOrderedBlockedKeyRetry = async (
	boss: PgBoss,
	blocked: QueueBlockedKey,
): Promise<boolean> => {
	const id = await queueOrderedBlockedEventId(boss, blocked);
	if (id === undefined) {
		return false;
	}
	const name = queueOrderedName(blocked.consumer);
	const response = await boss.retry(name, id);
	await queueOrderedKeyWake(boss, { key: blocked.key, name });
	return queueOrderedAffected(response) > 0;
};

/**
 * Releases a blocked key by deleting its failed Event, so the key moves on without it. The copy in
 * `<queueName>.dead` stays. false when the Consumer has no blocked Event for that key. One statement
 * that names the failed state, not a lookup then pg-boss's deleteJob: that deletes by id whatever
 * the state, so a retry between the two would lose an Event already running again.
 */
export const queueOrderedBlockedKeyGiveUp = async (
	boss: PgBoss,
	{ consumer, key }: QueueBlockedKey,
): Promise<boolean> => {
	const name = queueOrderedName(consumer);
	const { rows } = await boss
		.getDb()
		.executeSql(
			"DELETE FROM queue.job WHERE name = $1 AND singleton_key = $2 AND policy = 'key_strict_fifo' AND state = 'failed' RETURNING id",
			[name, key],
		);
	await queueOrderedKeyWake(boss, { key, name });
	return rows.length > 0;
};
