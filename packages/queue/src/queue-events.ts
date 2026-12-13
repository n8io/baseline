import type { PgBoss } from "pg-boss";
import { type Queue, queueBossGet, queueSchema } from "./queue.ts";
import { queueBossSend } from "./queue-boss-send.ts";
import type { Consumer } from "./queue-consumer.ts";
import { queueConsumersStart } from "./queue-consumers-start.ts";
import { queueConsumersSubscribe } from "./queue-consumers-subscribe.ts";
import { queueField } from "./queue-field.ts";
import { queueOrderedName } from "./queue-ordered.ts";
import type { QueueSql } from "./queue-sql.ts";

/** What a Use case publishes Events through inside its transaction. One per transaction. */
export type EventsPublisher<M> = {
	/**
	 * `key` is the Event key: the id of the model the Event is about. Events with the same key reach each Consumer
	 * one at a time, in the order their transactions committed; other keys run beside them.
	 */
	publish<K extends keyof M & string>(event: {
		name: K;
		data: M[K];
		key: string;
	}): Promise<void>;
	/**
	 * Call it once the transaction has committed; on a rollback, drop the publisher instead. A
	 * transport that cannot write in the transaction sends what publish buffered here.
	 */
	committed(): Promise<void>;
};

/**
 * How Events travel between contexts. An entry point opens one (queueEventsCreate) and nothing
 * else names the transport.
 */
export type Events = {
	/**
	 * false only when this process's own receiving loop is stuck, which a restart fixes; report it
	 * on /livez. An outage of the transport itself never makes it false.
	 */
	isAlive(): boolean;
	/**
	 * Every instance that may publish calls this at boot, so no Event is sent before its Consumers
	 * are known. Safe to repeat on any number of instances.
	 */
	consumersSubscribe(consumers: readonly Consumer[]): Promise<void>;
	/** Subscribes, then starts running the Consumers (Worker process only). */
	consumersStart(consumers: readonly Consumer[]): Promise<void>;
	/** `transaction` is the open transaction's client. */
	publisherCreate<M extends Record<string, unknown>>(
		transaction: QueueSql,
	): EventsPublisher<M>;
};

// Every Event names its key; an empty one would put unrelated Events in one line.
const queueEventKeyAssert = (name: string, key: string): void => {
	if (key === "") {
		throw new TypeError(`publish: key must not be empty (Event ${name})`);
	}
};

// The first half of the advisory lock every publish takes on its key ("queu" in ASCII); the second
// half is a hash of the key. Two unrelated keys with one hash only wait for each other.
const queueKeyLockClass = 0x71756575;
const queueKeyLockSql = "SELECT pg_advisory_xact_lock($1, hashtext($2))";

// The queues an Event goes to. The first publish of a key also takes its lock in the same
// statement (only when a queue is subscribed, as the separate lock was), one round trip fewer.
const queueSubscribed = async ({
	key,
	locked,
	name,
	transaction,
}: {
	key: string;
	locked: Set<string>;
	name: string;
	transaction: QueueSql;
}): Promise<string[]> => {
	const event = queueOrderedName(name);
	const { rows } = locked.has(key)
		? await transaction.query(
				"SELECT name FROM queue.subscription WHERE event = $1 ORDER BY name",
				[event],
			)
		: await transaction.query(
				`SELECT name FROM queue.subscription
				WHERE event = $1 AND (SELECT true FROM pg_advisory_xact_lock($2, hashtext($3)))
				ORDER BY name`,
				[event, queueKeyLockClass, key],
			);
	const names = rows.map((row: unknown) => String(queueField(row, "name")));
	if (names.length > 0) {
		locked.add(key);
	}
	return names;
};

// A publish puts its jobs at the end of their key's line. pg-boss stamps a job with its
// transaction's start time and breaks a tie by a random id, so without this a transaction that
// began earlier, or two Events in one transaction, could run out of order. The stamp is the clock
// at the publish, or just after the key's last waiting job when the clock has not moved past it
// (a failover to a server whose clock is behind). It is written by pg-boss's own insert, in place
// of the time that insert would write, so a send costs one statement and the job is written once.
// `j` is that insert's row of the job and `q` its queue.
const queueJobCreatedOn = `${queueSchema}.job_now() as created_on`;
const queueJobCreatedOnStamped = `GREATEST(clock_timestamp(), (
		SELECT max(o.created_on) + interval '1 microsecond' FROM ${queueSchema}.job o
		WHERE o.name = q.name AND o.singleton_key = j."singletonKey" AND o.state = 'created'
			AND NOT o.blocked AND o.policy = q.policy
	)) as created_on`;

// The same stamp as an update of the jobs once written, for an insert of pg-boss's that does not
// write the time as queueJobCreatedOn expects (a pg-boss version that changed it).
const queueJobsStamp = `
	UPDATE queue.job j SET created_on = GREATEST(clock_timestamp(), (
		SELECT max(o.created_on) + interval '1 microsecond' FROM queue.job o
		WHERE o.name = j.name AND o.singleton_key = j.singleton_key AND o.state = 'created'
			AND NOT o.blocked AND o.policy = j.policy AND o.id <> j.id
	))
	WHERE j.name = ANY($1::text[]) AND j.id = ANY($2::uuid[])`;

// The queues an Event goes to, asked of the database once per Event in a transaction.
const queueNamesOf = async ({
	key,
	locked,
	name,
	subscriptions,
	transaction,
}: {
	key: string;
	locked: Set<string>;
	name: string;
	subscriptions: Map<string, string[]>;
	transaction: QueueSql;
}): Promise<string[]> => {
	const known = subscriptions.get(name);
	if (known?.length === 0) {
		return [];
	}
	const names =
		known ?? (await queueSubscribed({ key, locked, name, transaction }));
	subscriptions.set(name, names);
	return names;
};

// Takes the key's lock once per transaction.
const queueKeyLock = async ({
	key,
	locked,
	transaction,
}: {
	key: string;
	locked: Set<string>;
	transaction: QueueSql;
}): Promise<void> => {
	if (locked.has(key)) {
		return;
	}
	await transaction.query(queueKeyLockSql, [queueKeyLockClass, key]);
	locked.add(key);
};

// Sends the Event's job to each queue, one at a time (one client runs one query at a time), and
// gives the jobs whose insert did not write the stamp.
const queueJobsSend = async ({
	boss,
	data,
	db,
	isStamped,
	key,
	names,
}: {
	boss: PgBoss;
	data: unknown;
	db: Parameters<typeof queueBossSend>[0]["db"];
	isStamped: () => boolean;
	key: string;
	names: string[];
}): Promise<{ id: string | null; queueName: string }[]> => {
	const unstamped: { id: string | null; queueName: string }[] = [];
	for (const queueName of names) {
		const id = await queueBossSend({ boss, data, db, key, queueName });
		if (!isStamped()) {
			unstamped.push({ id, queueName });
		}
	}
	return unstamped;
};

/**
 * Events on the queue. Each publish writes its jobs on the transaction's client, so they commit or
 * roll back with the rows (outbox). The queue's own publish reads the subscriptions through the
 * pool, which would hold a second connection per transaction; here they are read on the
 * transaction's client, and each subscribed queue gets its job one send at a time (one client runs
 * one query at a time).
 *
 * Order: a publish first takes a lock on its key that lasts until the transaction ends, so two
 * transactions never hold jobs of one key at once, and the one that publishes first commits first.
 * Publish after the write the Event is about: a transaction that publishes before it writes can
 * deadlock with one that writes first, and Postgres then ends one of them.
 */
export const queueEventsCreate = (queue: Queue): Events => {
	const boss = queueBossGet(queue, "queueEventsCreate");
	return {
		consumersStart: (consumers) => queueConsumersStart(queue, consumers),
		consumersSubscribe: (consumers) =>
			queueConsumersSubscribe(queue, consumers),
		isAlive: () => queue.isAlive(),
		publisherCreate: (transaction) => {
			// Whether the last insert through `db` wrote the stamp itself.
			let stamped = false;
			const db = {
				executeSql: (text: string, values?: unknown[]) => {
					const [before, ...after] = text.split(queueJobCreatedOn);
					stamped = after.length === 1;
					return transaction.query(
						stamped ? `${before}${queueJobCreatedOnStamped}${after[0]}` : text,
						values,
					);
				},
			};
			// What this transaction already learned: the queues each Event goes to, and the keys it
			// holds the lock of (a lock lasts until the transaction ends), so a second publish of
			// either asks the database nothing again.
			const subscriptions = new Map<string, string[]>();
			const locked = new Set<string>();
			return {
				// The jobs are already in the transaction.
				committed: async () => undefined,
				publish: async ({ data, key, name }) => {
					queueEventKeyAssert(name, key);
					const names = await queueNamesOf({
						key,
						locked,
						name,
						subscriptions,
						transaction,
					});
					if (names.length === 0) {
						return;
					}
					await queueKeyLock({ key, locked, transaction });
					const unstamped = await queueJobsSend({
						boss,
						data,
						db,
						isStamped: () => stamped,
						key,
						names,
					});
					if (unstamped.length > 0) {
						await transaction.query(queueJobsStamp, [
							unstamped.map((job) => job.queueName),
							unstamped.map((job) => job.id),
						]);
					}
				},
			};
		},
	};
};

/** What `queueEventsPublisherMemoryCreate` takes. */
export type QueueEventsPublisherMemoryOptions<M> = {
	/** The array each publish is pushed to as `{ name, data, key }`. Default a new one. */
	// mutable: the publisher pushes each publish to it, so a test reads what was published.
	published?: { name: keyof M; data: unknown; key: string }[] | null;
};

/**
 * The memory twin of the `EventsPublisher` that `queueEventsCreate` hands out: it records each
 * publish in `published` and delivers nothing, so unit tests assert on the array, and a `memory://`
 * URL in development runs on it.
 * `queue-events-publisher.contract.ts` runs the same cases against both.
 */
export const queueEventsPublisherMemoryCreate = <
	M extends Record<string, unknown>,
>(
	options: QueueEventsPublisherMemoryOptions<M> = {},
): EventsPublisher<M> => {
	const published = options.published ?? [];
	return {
		committed: async () => undefined,
		publish: async ({ data, key, name }) => {
			queueEventKeyAssert(name, key);
			published.push({ data, key, name });
		},
	};
};
