import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { loggerErrorListen } from "@n8io/baseline-logger";
import { loggerTestRecord } from "@n8io/baseline-logger/testing";
import {
	type PostgresPool,
	postgresPoolCreate,
	postgresTransactionRun,
} from "@n8io/baseline-postgres";
import { ok, type Result } from "@n8io/baseline-result";
import { type Attributes, createNoopMeter, metrics } from "@opentelemetry/api";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { postgresTestDatabaseCreate } from "../../../test/postgres/postgres-test-database.ts";
import {
	type Consumer,
	type Inbox,
	type Queue,
	queueConsumerCreate,
	queueCreate,
	queueEventsCreate,
	queueInboxInsert,
	queueMigrate,
} from "./index.ts";
import { queueBossGet } from "./queue.ts";
import { queueLoggerDefault } from "./queue-logger-default.ts";
import {
	queueOrderedBlockedKeyGiveUp,
	queueOrderedBlockedKeyRetry,
} from "./queue-ordered.ts";
import { queueOrderedBlockedKeysWatch } from "./queue-ordered-blocked-keys-watch.ts";
import { queueWaitFor } from "./queue-wait-for.ts";
import { queueWorkersWake } from "./queue-workers-wake.ts";

// A hand-written meter provider, set before the queue takes its instruments: each counter add and
// gauge record lands here, whichever worker made it.
type Recorded = {
	attributes: Attributes;
	metric: string;
	value: number;
};
const recorded: Recorded[] = [];
const instrument = (metric: string) => {
	const record = (value: number, attributes: Attributes = {}) => {
		recorded.push({ attributes, metric, value });
	};
	return { add: record, record };
};
metrics.setGlobalMeterProvider({
	getMeter: () => ({
		...createNoopMeter(),
		createCounter: instrument,
		createGauge: instrument,
		createHistogram: instrument,
		createObservableGauge: () => ({
			addCallback: () => undefined,
			removeCallback: () => undefined,
		}),
	}),
});

// One field of the object a logger call was given first.
const logFieldOf = (fields: unknown, name: string): unknown =>
	typeof fields === "object" && fields !== null
		? Reflect.get(fields, name)
		: undefined;

// The tests are the caller here.
const bossGet = (queue: Queue) => queueBossGet(queue, "test");

type Moved = { key: string; seq: number };
type Events = Record<string, Moved>;

let databaseUrl: string;
let pgPool: PostgresPool;
// Publishes only; each test starts its own workers.
let publisher: Queue;
const closing: AsyncDisposable[] = [];
const bosses: ReturnType<typeof bossGet>[] = [];

beforeAll(async () => {
	databaseUrl = await postgresTestDatabaseCreate();
	await queueMigrate({ databaseUrl });
	pgPool = postgresPoolCreate({ databaseUrl });
	await pgPool.query(
		"CREATE TABLE handled (consumer text NOT NULL, key text NOT NULL, seq int NOT NULL, at timestamptz NOT NULL DEFAULT clock_timestamp())",
	);
	publisher = await queueCreate({ pgPool, role: "publisher" });
});

afterAll(async () => {
	for (const resource of closing.reverse()) {
		await resource[Symbol.asyncDispose]();
	}
	await publisher.close();
	await pgPool.end();
});

// A worker and its own pool, which a Consumer can run on, as in a Worker process.
const workerCreate = async (
	max = 4,
	concurrency = 4,
): Promise<{ queue: Queue; workerPool: PostgresPool }> => {
	const workerPool = postgresPoolCreate({ databaseUrl, max });
	const queue = await queueCreate({
		concurrency,
		pgPool: workerPool,
		role: "worker",
	});
	closing.push(workerPool, queue);
	bosses.push(bossGet(queue));
	return { queue, workerPool };
};

const worker = async (max = 4, concurrency = 4): Promise<Queue> =>
	(await workerCreate(max, concurrency)).queue;

const workersWakeAll = (): void => {
	for (const boss of bosses) {
		queueWorkersWake(boss);
	}
};

// Waits for a condition on the data, waking every worker to poll at each check, so the wait is
// for the work and not for a poll delay.
const waitWoken = <Value>(
	check: () => Promise<Value> | Value,
	interval = 100,
): Promise<Value> =>
	queueWaitFor(
		() => {
			workersWakeAll();
			return check();
		},
		{ interval },
	);

// A Consumer that records each Event it handles, once, the way a Use case with an inbox does.
// `fail` throws before the commit when it says so. It runs on `runPool`, the publishers' pool
// unless a test gives it a worker's own.
const consumerCreate = ({
	eventName,
	fail = () => false,
	queueName,
	runPool,
}: {
	eventName: string;
	fail?: (event: Moved) => boolean;
	queueName: string;
	runPool?: PostgresPool;
}): Consumer =>
	queueConsumerCreate({
		eventName,
		queueName,
		run: async (
			event,
			inbox: Inbox,
		): Promise<Result<undefined, { type: string }>> => {
			let inserted = false;
			const result = await postgresTransactionRun<undefined, { type: string }>({
				pgPool: runPool ?? pgPool,
				work: async (pgClient) => {
					if (!(await queueInboxInsert(pgClient, inbox))) {
						return ok(undefined);
					}
					if (fail(event)) {
						throw new Error(`Injected failure for ${event.key} ${event.seq}`);
					}
					await pgClient.query(
						"INSERT INTO handled (consumer, key, seq) VALUES ($1, $2, $3)",
						[queueName, event.key, event.seq],
					);
					inserted = true;
					return ok(undefined);
				},
			});
			if (inserted) {
				handledNoted(queueName);
			}
			return result;
		},
		schema: z.object({ key: z.string(), seq: z.number() }),
	});

// Wakes the workers as each publish commits, so a drain waits on the commit, not a poll. A test
// that publishes hundreds of Events to many workers passes `wake: false`: a wake per publish has
// every worker poll at once, and on a 2-CPU runner those polls cost more than the work. Its
// handledWait wakes them instead.
const publish = async (
	name: string,
	events: Moved[],
	{ wake = true }: { wake?: boolean | null } = {},
): Promise<unknown> => {
	const committed = await postgresTransactionRun({
		pgPool,
		work: async (pgClient) => {
			const fooEvents =
				queueEventsCreate(publisher).publisherCreate<Events>(pgClient);
			for (const data of events) {
				await fooEvents.publish({ data, key: data.key, name });
			}
			return ok(undefined);
		},
	});
	if (wake) {
		workersWakeAll();
	}
	return committed;
};

// The seqs a Consumer handled for one key, in the order it handled them.
const handled = async (consumer: string, key?: string): Promise<number[]> =>
	(
		await pgPool.query<{ seq: number }>(
			"SELECT seq FROM handled WHERE consumer = $1 AND ($2::text IS NULL OR key = $2) ORDER BY at",
			[consumer, key ?? null],
		)
	).rows.map((row) => row.seq);

const handledCount = async (consumer: string): Promise<number> =>
	(
		await pgPool.query<{ count: number }>(
			"SELECT count(*)::int AS count FROM handled WHERE consumer = $1",
			[consumer],
		)
	).rows[0]?.count ?? 0;

// Each Consumer's commits in this process, announced as they land: a wait for a count sleeps until
// the next commit of that Consumer, and reads the table only when one lands (no fixed poll).
const handledListeners = new Map<string, Set<() => void>>();
const handledNoted = (consumer: string): void => {
	for (const listener of handledListeners.get(consumer) ?? []) {
		listener();
	}
};
// Resolves on the next commit of the Consumer. Registered before the table is read, so a commit
// between the read and the wait is not missed.
const handledNext = (consumer: string): Promise<void> =>
	new Promise((resolve) => {
		const listeners = handledListeners.get(consumer) ?? new Set<() => void>();
		const listener = (): void => {
			listeners.delete(listener);
			resolve();
		};
		listeners.add(listener);
		handledListeners.set(consumer, listeners);
	});

// Wakes every worker before each wait, so a job just made ready (a released key, the next Event of
// a key) runs now and not at the next 2 s poll. Some jobs become ready with no commit to announce
// them (a failed attempt's retry, an Event published with `wake: false`), so the wait also wakes
// the workers every 50 ms.
const handledWakeMs = 50;
const handledWait = async (consumer: string, count: number): Promise<void> => {
	for (;;) {
		const next = handledNext(consumer);
		workersWakeAll();
		if ((await handledCount(consumer)) >= count) {
			break;
		}
		await Promise.race([next, sleep(handledWakeMs)]);
	}
	expect(await handledCount(consumer)).toBe(count);
};

// The same wait, for a load of many workers, which keep each other busy.
const handledWaitBusy = handledWait;

// Retries at once, so a test does not wait out the real delays.
const retryFast = (consumer: string, retryLimit: number): Promise<void> =>
	bossGet(publisher).updateQueue(`${consumer}.ordered`, {
		retryBackoff: false,
		retryDelay: 0,
		retryLimit,
	});

describe("order per key", () => {
	describe("12 workers", () => {
		const names = { eventName: "foo.moved", queueName: "ledger.foo-moved" };
		const failedOnce = new Set<string>();
		// The third Event of every key fails its first attempt, on whichever worker runs it.
		const fail = ({ key, seq }: Moved): boolean => {
			if (seq !== 3 || failedOnce.has(key)) {
				return false;
			}
			failedOnce.add(key);
			return true;
		};

		// The workers start before the timed test, so the test times the Events and not the 12 starts.
		beforeAll(async () => {
			// Each worker's Consumer runs on that worker's pool, as in a Worker process, so the 20
			// publishers below never hold its Events back in a queue for the publishers' pool.
			await Promise.all(
				Array.from({ length: 12 }, async () => {
					const { queue, workerPool } = await workerCreate(3);
					await queueEventsCreate(queue).consumersStart([
						consumerCreate({ ...names, fail, runPool: workerPool }),
					]);
				}),
			);
			// After the workers start: each start applies the queue's own retry settings again.
			await retryFast(names.queueName, 4);
		});

		it("keep 80 Events over 20 keys in order, each handled once, with a retry on every key", async () => {
			// Each key's Events one after another, each in its own transaction; the keys beside each other.
			await Promise.all(
				Array.from({ length: 20 }, async (_, key) => {
					for (let seq = 1; seq <= 4; seq += 1) {
						await publish(names.eventName, [{ key: `foo_${key}`, seq }], {
							wake: false,
						});
					}
				}),
			);
			await handledWaitBusy(names.queueName, 80);

			const early = await pgPool.query(
				`SELECT key, seq FROM (
				SELECT key, seq, max(seq) OVER (PARTITION BY key ORDER BY at ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS before
				FROM handled WHERE consumer = $1
			) ordered WHERE seq < before`,
				[names.queueName],
			);
			expect(early.rows).toEqual([]);
			const distinct = await pgPool.query(
				"SELECT count(DISTINCT (key, seq))::int AS count FROM handled WHERE consumer = $1",
				[names.queueName],
			);
			expect(distinct.rows).toEqual([{ count: 80 }]);
			expect(failedOnce.size).toBe(20);
		});
	});

	it("one worker drains a single busy key, in order", async () => {
		const names = { eventName: "foo.busy", queueName: "ledger.foo-busy" };
		const consumer = consumerCreate(names);
		await queueEventsCreate(publisher).consumersSubscribe([consumer]);
		for (let seq = 1; seq <= 20; seq += 10) {
			await publish(
				names.eventName,
				Array.from({ length: 10 }, (_, index) => ({
					key: "foo_busy",
					seq: seq + index,
				})),
			);
		}

		await queueEventsCreate(await worker()).consumersStart([consumer]);
		await handledWait(names.queueName, 20);

		expect(await handled(names.queueName)).toEqual(
			Array.from({ length: 20 }, (_, index) => index + 1),
		);
	});
});

describe("a slow Event", () => {
	it("holds back only its own key on other workers, not the Events fetched with it", async () => {
		const names = { eventName: "foo.slow", queueName: "ledger.foo-slow" };
		let release = (): void => undefined;
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		const consumer = queueConsumerCreate({
			...names,
			run: async (event) => {
				if (event.key === "foo_slow") {
					await gate;
				}
				await pgPool.query(
					"INSERT INTO handled (consumer, key, seq) VALUES ($1, $2, $3)",
					[names.queueName, event.key, event.seq],
				);
				handledNoted(names.queueName);
				return ok(undefined);
			},
			schema: z.object({ key: z.string(), seq: z.number() }),
		});
		await queueEventsCreate(publisher).consumersSubscribe([consumer]);
		await publish(names.eventName, [
			{ key: "foo_slow", seq: 1 },
			{ key: "foo_quick", seq: 1 },
			{ key: "foo_quick", seq: 2 },
			{ key: "foo_slow", seq: 2 },
		]);

		// The first worker's fetch takes the first Event of both keys together and stays busy with the
		// slow one. The quick one is settled as it ends, so a second worker can take its key's next.
		await queueEventsCreate(await worker()).consumersStart([consumer]);
		await handledWait(names.queueName, 1);
		await queueEventsCreate(await worker()).consumersStart([consumer]);
		await handledWait(names.queueName, 2);
		expect(await handled(names.queueName, "foo_quick")).toEqual([1, 2]);
		expect(await handled(names.queueName, "foo_slow")).toEqual([]);

		release();
		await handledWait(names.queueName, 4);
		expect(await handled(names.queueName, "foo_slow")).toEqual([1, 2]);
	});
});

describe("order at publish", () => {
	const names = { eventName: "foo.renamed", queueName: "search.foo-renamed" };
	const consumer = consumerCreate(names);
	// Runs the Consumer only once the Events are committed, so only their stamps decide the order.
	const drained = async (key: string, count: number): Promise<number[]> => {
		await waitWoken(async () =>
			expect(await handled(names.queueName, key)).toHaveLength(count),
		);
		return handled(names.queueName, key);
	};

	beforeAll(async () => {
		await queueEventsCreate(publisher).consumersSubscribe([consumer]);
	});

	it("two overlapping transactions on one key arrive in commit order, not in start order", async () => {
		const events = queueEventsCreate(publisher);
		const first = await pgPool.connect();
		const second = await pgPool.connect();
		try {
			// `first` starts first, but `second` changes the model and commits first.
			await first.query("BEGIN");
			await first.query("SELECT now()");
			await second.query("BEGIN");
			await events.publisherCreate<Events>(second).publish({
				data: { key: "foo_a", seq: 1 },
				key: "foo_a",
				name: names.eventName,
			});
			await second.query("COMMIT");
			await events.publisherCreate<Events>(first).publish({
				data: { key: "foo_a", seq: 2 },
				key: "foo_a",
				name: names.eventName,
			});
			await first.query("COMMIT");
		} finally {
			first.release();
			second.release();
		}

		await queueEventsCreate(await worker()).consumersStart([consumer]);

		expect(await drained("foo_a", 2)).toEqual([1, 2]);
	});

	it("a publish waits for another transaction's publish on its key, and not for other keys", async () => {
		const events = queueEventsCreate(publisher);
		const first = await pgPool.connect();
		const second = await pgPool.connect();
		try {
			await first.query("BEGIN");
			await events.publisherCreate<Events>(first).publish({
				data: { key: "foo_b", seq: 1 },
				key: "foo_b",
				name: names.eventName,
			});
			await second.query("BEGIN");
			await events.publisherCreate<Events>(second).publish({
				data: { key: "foo_c", seq: 1 },
				key: "foo_c",
				name: names.eventName,
			});
			const { rows: pids } = await second.query<{ pid: number }>(
				"SELECT pg_backend_pid() AS pid",
			);
			let published = false;
			const waiting = events
				.publisherCreate<Events>(second)
				.publish({
					data: { key: "foo_b", seq: 2 },
					key: "foo_b",
					name: names.eventName,
				})
				.then(() => {
					published = true;
				});
			// The second publish is held by Postgres on a lock: that is the wait, seen as it happens.
			await queueWaitFor(async () => {
				const { rows } = await pgPool.query<{ wait: string | null }>(
					"SELECT wait_event_type AS wait FROM pg_stat_activity WHERE pid = $1",
					[pids[0]?.pid],
				);
				expect(rows[0]?.wait).toBe("Lock");
			});
			expect(published).toBe(false);

			await first.query("COMMIT");
			await waiting;
			await second.query("COMMIT");
		} finally {
			first.release();
			second.release();
		}

		expect(await drained("foo_b", 2)).toEqual([1, 2]);
	});

	it("Events of one key in one transaction keep their publish order", async () => {
		await publish(
			names.eventName,
			Array.from({ length: 8 }, (_, index) => ({
				key: "foo_d",
				seq: index + 1,
			})),
		);

		expect(await drained("foo_d", 8)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
	});

	it("an Event sorts after its key's waiting Events when the clock is behind them", async () => {
		// A worker that never succeeds on this key keeps both Events waiting.
		const held = consumerCreate({
			eventName: "foo.held",
			queueName: "search.foo-held",
		});
		await queueEventsCreate(publisher).consumersSubscribe([held]);
		await publish("foo.held", [{ key: "foo_e", seq: 1 }]);
		// As after a failover to a server whose clock is an hour behind.
		await pgPool.query(
			"UPDATE queue.job SET created_on = now() + interval '1 hour' WHERE name = 'search.foo-held.ordered'",
		);
		await publish("foo.held", [{ key: "foo_e", seq: 2 }]);

		await queueEventsCreate(await worker()).consumersStart([held]);
		await handledWait("search.foo-held", 2);

		expect(await handled("search.foo-held")).toEqual([1, 2]);
	});

	it("refuses an empty key", async () => {
		await expect(
			publish(names.eventName, [{ key: "", seq: 1 }]),
		).rejects.toThrow("publish: key must not be empty (Event foo.renamed)");
	});
});

describe("a blocked key", () => {
	// The statements an operator runs when only psql is at hand, taken from the README so the
	// fallback is what is tested.
	const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
	const release = (verb: "UPDATE" | "DELETE", key: string): string => {
		const statement = new RegExp(`^${verb}[^;]+;`, "m").exec(readme)?.[0];
		if (statement === undefined) {
			throw new Error(`The README has no ${verb} statement`);
		}
		return statement
			.replace("billing.order-placed.ordered", "audit.foo-psql.ordered")
			.replace("order_123", key);
	};

	// A Consumer whose second Event of every key but foo_fine fails while `poison.on` is true, on a
	// worker that retries at once.
	const poisonedStart = async (names: {
		eventName: string;
		queueName: string;
	}): Promise<{ poison: { on: boolean }; queue: Queue }> => {
		const poison = { on: true };
		const consumer = consumerCreate({
			...names,
			fail: ({ key, seq }) => poison.on && key !== "foo_fine" && seq === 2,
		});
		const queue = await worker();
		await queueEventsCreate(queue).consumersStart([consumer]);
		await retryFast(names.queueName, 1);
		return { poison, queue };
	};

	// Resolves once every worker of the queue has completed a poll that began after this call, twice
	// over: the second poll only starts after the first poll's jobs have run.
	const pollsTwice = async (queue: Queue): Promise<void> => {
		const boss = bossGet(queue);
		for (let round = 0; round < 2; round += 1) {
			const since = Date.now();
			queueWorkersWake(boss);
			await queueWaitFor(
				() => {
					for (const wip of boss.getWipData()) {
						expect(wip.lastFetchedOn ?? 0).toBeGreaterThan(since);
					}
				},
				{ interval: 10, wake: boss },
			);
		}
	};

	const blockedWait = (queue: Queue, keys: string[]): Promise<void> =>
		waitWoken(async () =>
			expect((await queue.blockedKeys()).map(({ key }) => key)).toEqual(keys),
		);

	it("a poison Event blocks only its key, shows in blockedKeys(), and a publisher releases it with blockedKeyRetry or blockedKeyGiveUp", async () => {
		const names = {
			eventName: "foo.poisoned",
			queueName: "audit.foo-poisoned",
		};
		const { poison, queue } = await poisonedStart(names);

		const before = new Date();
		for (const seq of [1, 2, 3]) {
			await publish(names.eventName, [
				{ key: "foo_poison", seq },
				{ key: "foo_fine", seq },
			]);
		}
		await blockedWait(queue, ["foo_poison"]);
		expect(await publisher.blockedKeys()).toEqual([
			{
				consumer: names.queueName,
				deleteAt: expect.any(Date),
				key: "foo_poison",
				since: expect.any(Date),
			},
		]);
		const [blocked] = await queue.blockedKeys();
		expect(blocked?.since.getTime()).toBeGreaterThanOrEqual(
			before.getTime() - 1000,
		);
		// The queue's own deletion time, which the package leaves at pg-boss's 7 days.
		expect(
			(blocked?.deleteAt.getTime() ?? 0) - (blocked?.since.getTime() ?? 0),
		).toBe(7 * 86_400_000);
		await handledWait(names.queueName, 4);
		expect(await handled(names.queueName, "foo_fine")).toEqual([1, 2, 3]);
		expect(await handled(names.queueName, "foo_poison")).toEqual([1]);
		const boss = bossGet(queue);
		expect(await boss.findJobs("audit.foo-poisoned.dead")).toHaveLength(1);

		// A key that is not blocked, or a Consumer that has no such key, releases nothing.
		const notBlocked = [
			{ consumer: names.queueName, key: "foo_fine" },
			{ consumer: "audit.foo-unknown", key: "foo_poison" },
		];
		for (const release of notBlocked) {
			expect(await publisher.blockedKeyRetry(release)).toBe(false);
			expect(await publisher.blockedKeyGiveUp(release)).toBe(false);
		}
		// Nothing was released, so two polls after the attempts find nothing to run.
		await pollsTwice(queue);
		expect(await handled(names.queueName, "foo_poison")).toEqual([1]);
		expect((await publisher.blockedKeys()).map(({ key }) => key)).toEqual([
			"foo_poison",
		]);

		// Fixed and deployed: run it again. It runs before the Event waiting behind it.
		poison.on = false;
		const poisoned = { consumer: names.queueName, key: "foo_poison" };
		expect(await publisher.blockedKeyRetry(poisoned)).toBe(true);
		expect(await publisher.blockedKeyRetry(poisoned)).toBe(false);
		await handledWait(names.queueName, 6);
		expect(await handled(names.queueName, "foo_poison")).toEqual([1, 2, 3]);
		expect(await queue.blockedKeys()).toEqual([]);

		// Or give it up: the key moves on without it, and the copy in the dead letter queue stays.
		poison.on = true;
		for (const seq of [1, 2, 3]) {
			await publish(names.eventName, [{ key: "foo_given_up", seq }]);
		}
		await blockedWait(queue, ["foo_given_up"]);
		const givenUp = { consumer: names.queueName, key: "foo_given_up" };
		expect(await publisher.blockedKeyGiveUp(givenUp)).toBe(true);
		expect(await publisher.blockedKeyGiveUp(givenUp)).toBe(false);
		await handledWait(names.queueName, 8);
		expect(await handled(names.queueName, "foo_given_up")).toEqual([1, 3]);
		expect(await queue.blockedKeys()).toEqual([]);
		expect(await boss.findJobs("audit.foo-poisoned.dead")).toHaveLength(2);
	});

	it("the README's SQL fallback releases a blocked key either way", async () => {
		const names = { eventName: "foo.psql", queueName: "audit.foo-psql" };
		const { poison, queue } = await poisonedStart(names);
		for (const seq of [1, 2, 3]) {
			await publish(names.eventName, [{ key: "foo_retried", seq }]);
		}
		await blockedWait(queue, ["foo_retried"]);

		poison.on = false;
		const retried = await pgPool.query(release("UPDATE", "foo_retried"));
		expect(retried.rowCount).toBe(1);
		await handledWait(names.queueName, 3);
		expect(await handled(names.queueName, "foo_retried")).toEqual([1, 2, 3]);

		poison.on = true;
		for (const seq of [1, 2, 3]) {
			await publish(names.eventName, [{ key: "foo_given_up", seq }]);
		}
		await blockedWait(queue, ["foo_given_up"]);
		const discarded = await pgPool.query(release("DELETE", "foo_given_up"));
		expect(discarded.rowCount).toBe(1);
		await handledWait(names.queueName, 5);
		expect(await handled(names.queueName, "foo_given_up")).toEqual([1, 3]);
		expect(await queue.blockedKeys()).toEqual([]);
	});

	it("the README's listing is what blockedKeys() reads", () => {
		expect(readme).toContain(
			"SELECT name, singleton_key AS key, completed_on AS since,\n  completed_on + deletion_seconds * interval '1s' AS delete_at\nFROM queue.job WHERE policy = 'key_strict_fifo' AND state = 'failed';",
		);
	});
});

describe("concurrency", () => {
	it("a worker runs no more Events at once than its concurrency, across all its Consumers", async () => {
		let running = 0;
		let most = 0;
		let release = (): void => undefined;
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		const consumerSlow = (queueName: string) =>
			queueConsumerCreate({
				eventName: "foo.counted",
				queueName,
				run: async () => {
					running++;
					most = Math.max(most, running);
					await gate;
					running--;
					return ok(undefined);
				},
				schema: z.object({ key: z.string(), seq: z.number() }),
			});
		// A pool of 3 with 2 Events at once leaves a connection for the polls, as the Template does.
		const queue = await worker(3, 2);
		await queueEventsCreate(queue).consumersStart([
			consumerSlow("audit.foo-counted"),
			consumerSlow("search.foo-counted"),
		]);

		await publish(
			"foo.counted",
			Array.from({ length: 6 }, (_, seq) => ({ key: `foo_${seq}`, seq })),
		);

		// Both lanes of the worker are busy: the Events held at the gate are all it can run at once.
		await queueWaitFor(() => expect(running).toBe(2));
		for (let turn = 0; turn < 3; turn += 1) {
			await pgPool.query("SELECT 1");
		}
		expect(most).toBe(2);
		release();

		const done = async (): Promise<number> => {
			const { rows } = await pgPool.query<{ count: number }>(
				"SELECT count(*)::int AS count FROM queue.job WHERE name LIKE '%.foo-counted.ordered' AND state = 'completed'",
			);
			return rows[0]?.count ?? 0;
		};
		await waitWoken(async () => expect(await done()).toBe(12));
		expect(most).toBe(2);
	});
});

describe("queueOrderedBlockedKeysWatch", () => {
	it("reports each blocked key to error tracking, again after remindMs, warns before the deletion, and logs and counts a key the queue let go", async () => {
		// A logger that records and still logs, so an err reaches loggerErrorListen as in production.
		using error = loggerTestRecord({
			callThrough: true,
			logger: queueLoggerDefault(),
			method: "error",
		});
		using warn = loggerTestRecord({
			callThrough: true,
			logger: queueLoggerDefault(),
			method: "warn",
		});
		const reported: unknown[] = [];
		const listenStop = loggerErrorListen((err) => reported.push(err));
		const boss = bossGet(publisher);
		const consumer = "audit.foo-watched";
		const name = `${consumer}.ordered`;
		await boss.createQueue(name, { policy: "key_strict_fifo" });
		// The watch reads this clock, not the wall's: the test moves time on by `elapsed` instead of
		// waiting for it, and the deletion times below are far enough off that the real time the
		// test takes, and the queue's own sweep of failed Events, never reach them.
		let elapsed = 0;
		const clock = async (): Promise<number> => {
			const { rows } = await pgPool.query<{ now: Date }>("SELECT now() AS now");
			return (rows[0]?.now.getTime() ?? 0) + elapsed;
		};
		const elapse = (seconds: number) => {
			elapsed += seconds * 1000;
		};
		// An Event the queue failed by itself, so no Consumer has logged it, with a deletion time of
		// its own: foo_held has a lot of time and an Event waiting behind it, the others a fraction
		// of the 3000 s remindMs (the warning's lead) past it.
		const blockedCreate = async (key: string, deletionSeconds: number) => {
			const id = await boss.send(name, {}, { singletonKey: key });
			await pgPool.query(
				"UPDATE queue.job SET state = 'failed', completed_on = now() - interval '10 seconds', deletion_seconds = $2 + 10 WHERE id = $1",
				[id, deletionSeconds],
			);
		};
		await blockedCreate("foo_held", 3_600_000);
		await boss.send(name, {}, { singletonKey: "foo_held" });
		await blockedCreate("foo_retried_late", 1000);
		await blockedCreate("foo_expiring", 4000);
		await blockedCreate("foo_given_up", 7000);
		const logs = (
			spy: typeof error | typeof warn,
			message: string,
			key: string,
		) =>
			spy.calls.filter(
				(call: unknown[]) =>
					call[1] === message && logFieldOf(call[0], "key") === key,
			);
		const blockedMessage =
			"Event key is blocked until released; its later Events wait";
		const expiredMessage =
			"Blocked Event was deleted unreleased; its key moved on without it";
		const warnMessage =
			"Event key is still blocked; the queue deletes its failed Event from deleteAt unless it is released first";
		const attributes = { "messaging.destination.name": consumer };
		const ofMetric = (metric: string) =>
			recorded.filter(
				(entry) =>
					entry.metric === metric &&
					entry.attributes["messaging.destination.name"] === consumer,
			);
		const last = (metric: string) => {
			const entry = ofMetric(metric).at(-1);
			return entry && [entry.value, entry.attributes];
		};

		const stop = queueOrderedBlockedKeysWatch(boss, {
			checkMs: 100,
			clock,
			remindMs: 3_000_000,
		});
		try {
			await queueWaitFor(
				() =>
					expect(last("baseline.queue.blocked_key.count")).toEqual([
						4,
						attributes,
					]),
				{ interval: 50 },
			);
			// One report per key, under one error whose message names the Consumer but no key.
			expect(reported).toHaveLength(4);
			for (const err of reported) {
				expect(err).toMatchObject({
					message: `An Event key of ${consumer} is blocked until released`,
					name: "QueueBlockedKeyError",
				});
			}
			expect(logs(error, blockedMessage, "foo_held")[0]?.[0]).toMatchObject({
				deleteAt: expect.any(Date),
				key: "foo_held",
				queue: consumer,
				since: expect.any(Date),
			});
			expect(
				last("baseline.queue.blocked_key.age")?.[0],
			).toBeGreaterThanOrEqual(10);
			expect(last("baseline.queue.blocked_key.waiting_event.count")).toEqual([
				1,
				attributes,
			]);
			// Retried after its deleteAt but before the queue's sweep: no expiry, since its row stays.
			elapse(1200);
			expect(
				await queueOrderedBlockedKeyRetry(boss, {
					consumer,
					key: "foo_retried_late",
				}),
			).toBe(true);
			// The ones with a remindMs or less left are warned about, the one with far more is not.
			await queueWaitFor(
				() => expect(logs(warn, warnMessage, "foo_expiring")).toHaveLength(1),
				{ interval: 50 },
			);
			elapse(2900);
			await queueWaitFor(
				() => expect(logs(warn, warnMessage, "foo_given_up")).toHaveLength(1),
				{ interval: 50 },
			);
			expect(logs(warn, warnMessage, "foo_held")).toHaveLength(0);

			// Given up in time: nothing more about it.
			expect(
				await queueOrderedBlockedKeyGiveUp(boss, {
					consumer,
					key: "foo_given_up",
				}),
			).toBe(true);
			// Past its deadline, the queue's sweep deletes foo_expiring (done by hand here).
			await pgPool.query(
				"DELETE FROM queue.job WHERE name = $1 AND singleton_key = 'foo_expiring' AND state = 'failed'",
				[name],
			);
			await queueWaitFor(
				() =>
					expect(logs(error, expiredMessage, "foo_expiring")).toHaveLength(1),
				{ interval: 50 },
			);
			expect(
				ofMetric("baseline.queue.blocked_key.expirations").map((entry) => [
					entry.value,
					entry.attributes,
				]),
			).toEqual([[1, attributes]]);
			expect(reported).toContainEqual(
				expect.objectContaining({ name: "QueueBlockedKeyExpiredError" }),
			);
			expect(logs(warn, warnMessage, "foo_retried_late")).toHaveLength(1);
			expect(logs(error, expiredMessage, "foo_retried_late")).toHaveLength(0);
			expect(logs(error, expiredMessage, "foo_given_up")).toHaveLength(0);
			// Still blocked a remindMs later: logged and reported again.
			expect(
				logs(error, blockedMessage, "foo_held").length,
			).toBeGreaterThanOrEqual(2);

			await pgPool.query("DELETE FROM queue.job WHERE name = $1", [name]);
			await queueWaitFor(
				() => {
					expect(last("baseline.queue.blocked_key.count")).toEqual([
						0,
						attributes,
					]);
					expect(last("baseline.queue.blocked_key.age")).toEqual([
						0,
						attributes,
					]);
					expect(
						last("baseline.queue.blocked_key.waiting_event.count"),
					).toEqual([0, attributes]);
				},
				{ interval: 50 },
			);
			// foo_held was deleted before its deadline, as a give-up would: no expiry.
			expect(logs(error, expiredMessage, "foo_held")).toHaveLength(0);
		} finally {
			stop();
			listenStop();
		}
		// Deliberate: the test asserts the watch stops. A check under way when it stopped may still
		// report; over the next windows, longer than its 100 ms check, none starts.
		await sleep(300);
		const calls = ofMetric("baseline.queue.blocked_key.count").length;
		await sleep(300);
		expect(ofMetric("baseline.queue.blocked_key.count")).toHaveLength(calls);
	});
});
