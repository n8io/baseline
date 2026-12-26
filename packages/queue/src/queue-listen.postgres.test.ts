import { loggerTestRecord } from "@n8io/baseline-logger/testing";
import {
	type PostgresPool,
	postgresPoolCreate,
	postgresTransactionRun,
} from "@n8io/baseline-postgres";
import { ok } from "@n8io/baseline-result";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { postgresTestDatabaseCreate } from "../../../test/postgres/postgres-test-database.ts";
import {
	type Queue,
	type QueuePool,
	queueConsumerCreate,
	queueCreate,
	queueEventsCreate,
	queueMigrate,
} from "./index.ts";
import { queueBossGet } from "./queue.ts";
import { queueLoggerDefault } from "./queue-logger-default.ts";
import { queueWaitFor } from "./queue-wait-for.ts";

const queueName = "search.foo-created";

// No test here wakes a worker by hand: only Postgres, or the slow check 30 s later, does.
let pgPool: PostgresPool;
let publisher: Queue;
let opened: AsyncDisposableStack;

beforeEach(async () => {
	const databaseUrl = await postgresTestDatabaseCreate();
	await queueMigrate({ databaseUrl });
	opened = new AsyncDisposableStack();
	pgPool = opened.use(postgresPoolCreate({ databaseUrl }));
	publisher = opened.use(await queueCreate({ pgPool, role: "publisher" }));
	await queueEventsCreate(publisher).consumersSubscribe([
		consumerCreate(async () => undefined),
	]);
});

afterEach(() => opened.disposeAsync());

const consumerCreate = (run: (fooId: string) => Promise<void>) =>
	queueConsumerCreate({
		eventName: "foo.created",
		queueName,
		run: async (event) => {
			await run(event.fooId);
			return ok(undefined);
		},
		schema: z.object({ fooId: z.string() }),
	});

const workerStart = async (
	run: (fooId: string) => Promise<void>,
	pool: QueuePool = pgPool,
): Promise<Queue> => {
	const queue = opened.use(await queueCreate({ pgPool: pool, role: "worker" }));
	await queueEventsCreate(queue).consumersStart([consumerCreate(run)]);
	await queueWaitFor(() => expect(fetchedOn(queue)).toBeGreaterThan(0));
	return queue;
};

// When this Worker last asked the Consumer's queue for jobs.
const fetchedOn = (queue: Queue): number =>
	queueBossGet(queue, "test")
		.getWipData()
		.find((wip) => wip.name === `${queueName}.ordered`)?.lastFetchedOn ?? 0;

const publish = (...events: { fooId: string; key: string }[]) =>
	postgresTransactionRun({
		pgPool,
		work: async (pgClient) => {
			const eventPublisher = queueEventsCreate(publisher).publisherCreate<{
				"foo.created": { fooId: string };
			}>(pgClient);
			for (const { fooId, key } of events) {
				await eventPublisher.publish({
					data: { fooId },
					key,
					name: "foo.created",
				});
			}
			return ok(undefined);
		},
	});

describe("a Worker that Postgres tells about new jobs", () => {
	it("asks nothing for longer than the 2 s poll, then runs an Event at once", async () => {
		const handled: string[] = [];
		const worker = await workerStart(async (fooId) => {
			handled.push(fooId);
		});
		const idleSince = fetchedOn(worker);
		await new Promise((resolve) => setTimeout(resolve, 2_500));

		expect(fetchedOn(worker)).toBe(idleSince);
		await publish({ fooId: "foo_1", key: "foo_1" });
		await queueWaitFor(() => expect(handled).toEqual(["foo_1"]), {
			timeout: 1_000,
		});
	});

	it("runs an Event published while its connection was down once it is back", async () => {
		using _warn = loggerTestRecord({
			logger: queueLoggerDefault(),
			method: "warn",
		});
		const handled: string[] = [];
		await workerStart(async (fooId) => {
			handled.push(fooId);
		});
		const { rowCount } = await pgPool.query(
			"SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND query LIKE 'UNLISTEN%'",
		);

		expect(rowCount).toBe(1);
		await publish({ fooId: "foo_1", key: "foo_1" });
		await queueWaitFor(() => expect(handled).toEqual(["foo_1"]));
	});

	it("runs a key's next Event on an idle Worker as soon as the key is free, while another Event of the same fetch still runs", async () => {
		const handled: string[] = [];
		const slow = Promise.withResolvers<void>();
		const first = Promise.withResolvers<void>();
		const run = async (fooId: string): Promise<void> => {
			await { first: first.promise, slow: slow.promise }[fooId];
			handled.push(fooId);
		};
		await workerStart(run);
		await publish({ fooId: "slow", key: "a" }, { fooId: "first", key: "b" });
		await queueWaitFor(async () => {
			const { rows } = await pgPool.query(
				"SELECT id FROM queue.job WHERE state = 'active'",
			);
			expect(rows).toHaveLength(2);
		});
		const idle = await workerStart(run);
		const idleSince = fetchedOn(idle);
		await publish({ fooId: "second", key: "b" });
		// The idle Worker was told, and found the key taken.
		await queueWaitFor(() =>
			expect(fetchedOn(idle)).toBeGreaterThan(idleSince),
		);

		first.resolve();
		await queueWaitFor(() => expect(handled).toEqual(["first", "second"]), {
			timeout: 1_000,
		});
		slow.resolve();
	});

	it("runs what waited behind a blocked key as soon as another process releases it", async () => {
		using _error = loggerTestRecord({
			logger: queueLoggerDefault(),
			method: "error",
		});
		const handled: string[] = [];
		await workerStart(async (fooId) => {
			if (fooId === "poison") {
				throw new Error("poison");
			}
			handled.push(fooId);
		});
		await queueBossGet(publisher, "test").send(
			`${queueName}.ordered`,
			{ fooId: "poison" },
			{ retryLimit: 0, singletonKey: "a" },
		);
		await queueWaitFor(async () =>
			expect(await publisher.blockedKeys()).toHaveLength(1),
		);
		await publish({ fooId: "next", key: "a" });

		expect(
			await publisher.blockedKeyGiveUp({ consumer: queueName, key: "a" }),
		).toBe(true);
		await queueWaitFor(() => expect(handled).toEqual(["next"]), {
			timeout: 1_000,
		});
	});
});

describe("a Worker that Postgres cannot tell", () => {
	it("asks every 2 s when it cannot listen", async () => {
		using warnings = loggerTestRecord({
			logger: queueLoggerDefault(),
			method: "warn",
		});
		const handled: string[] = [];
		await workerStart(
			async (fooId) => {
				handled.push(fooId);
			},
			{
				listen: () => Promise.reject(new Error("PgBouncer")),
				query: (text, values) => pgPool.query(text, values),
			},
		);

		await publish({ fooId: "foo_1", key: "foo_1" });
		await queueWaitFor(() => expect(handled).toEqual(["foo_1"]));
		expect(warnings.calls).toHaveLength(1);
	});
});
