import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { integrationDatabaseCreate } from "./integration-database.ts";
import {
	type OtlpSpan,
	otlpReceiverEnvCreate,
	otlpReceiverSpanAncestors,
	otlpReceiverSpanAttribute,
	otlpReceiverStart,
} from "./otlp-receiver.ts";
import {
	type AppProcess,
	productionServerShutdownStarted,
	productionServerWaitFor,
	productionServerWorkerStart,
} from "./production-server.ts";

// A connection that `await using` ends; declared after the database, it ends before the drop.
const pgConnect = async (
	databaseUrl: string,
): Promise<AsyncDisposable & pg.Client> => {
	const pgClient = new pg.Client({ connectionString: databaseUrl });
	await pgClient.connect();
	return Object.assign(pgClient, {
		[Symbol.asyncDispose]: () => pgClient.end(),
	});
};

// Queues one foo.stale-archive job the way a cron tick would, through pg-boss itself (a
// dependency of @n8io/baseline-queue, not of the app).
const staleArchiveSend = async (databaseUrl: string): Promise<void> => {
	const fromQueue = createRequire(import.meta.resolve("@n8io/baseline-queue"));
	const { PgBoss } = (await import(
		pathToFileURL(fromQueue.resolve("pg-boss")).href
	)) as {
		PgBoss: new (
			options: Record<string, unknown>,
		) => {
			send(name: string, data: null): Promise<unknown>;
			start(): Promise<unknown>;
			stop(options: { graceful: boolean }): Promise<void>;
		};
	};
	const boss = new PgBoss({
		connectionString: databaseUrl,
		migrate: false,
		schedule: false,
		schema: "queue",
		supervise: false,
	});
	await boss.start();
	await boss.send("foo.stale-archive", null);
	await boss.stop({ graceful: false });
};

// The Worker's cold boot is the slow part, so it happens once, in the hook; the test then ends it.
const stack = new AsyncDisposableStack();
let databaseUrl: string;
let db: pg.Client;
let receiver: Awaited<ReturnType<typeof otlpReceiverStart>>;
let worker: AppProcess;

beforeAll(async () => {
	receiver = stack.use(await otlpReceiverStart());
	const database = stack.use(await integrationDatabaseCreate());
	databaseUrl = database.databaseUrl;
	db = stack.use(await pgConnect(databaseUrl));
	await db.query(
		`INSERT INTO foo.foo (id, name, created_by, created_at, updated_at)
		 VALUES (gen_random_uuid(), 'Stale', 'dev-admin', now() - interval '40 days', now() - interval '40 days')`,
	);
	worker = stack.use(
		await productionServerWorkerStart({
			databaseUrl,
			env: otlpReceiverEnvCreate(receiver),
		}),
	);
});

afterAll(async () => {
	await stack.disposeAsync();
});

describe("worker shutdown on SIGTERM", () => {
	it("finishes the job in flight, answers /readyz 503 and exits 0", async () => {
		// A lock that blocks the archive's UPDATE keeps the job running until the test lets go.
		await using locker = await pgConnect(databaseUrl);
		await locker.query("BEGIN");
		await locker.query("LOCK TABLE foo.foo IN SHARE MODE");
		await staleArchiveSend(databaseUrl);
		await productionServerWaitFor({
			what: "the archive UPDATE waiting on the lock",
			check: async () => {
				const { rows } = await db.query(
					`SELECT 1 FROM pg_stat_activity
				 WHERE wait_event_type = 'Lock' AND query ILIKE 'update "foo"."foo"%'`,
				);
				return rows.length === 1;
			},
		});

		worker.child.kill("SIGTERM");
		await productionServerShutdownStarted(worker);
		expect(worker.child.exitCode).toBeNull();
		await locker.query("COMMIT");

		expect(await worker.exited).toBe(0);
		const { rows: foos } = await db.query(
			"SELECT archived_at IS NOT NULL AS archived FROM foo.foo",
		);
		expect(foos).toEqual([{ archived: true }]);
		const { rows: jobs } = await db.query(
			"SELECT state FROM queue.job WHERE name = 'foo.stale-archive'",
		);
		expect(jobs).toEqual([{ state: "completed" }]);

		// The native-TS worker exports its use case span with pg spans under it.
		const spans = receiver.spans();
		const useCase = spans.find((span) => span.name === "fooStaleArchive");
		expect(useCase).toBeDefined();
		expect(
			spans.some(
				(span) =>
					otlpReceiverSpanAttribute(span, "db.system.name") === "postgresql" &&
					otlpReceiverSpanAncestors(span, spans).includes(useCase as OtlpSpan),
			),
		).toBe(true);
		// Queue polls, boot and maintenance run outside any trace and make no span. Redis still
		// makes one redis-connect span per connection it opens.
		expect(
			spans
				.filter(
					(span) =>
						!span.parentSpanId &&
						otlpReceiverSpanAttribute(span, "db.system.name") !== undefined,
				)
				.map((span) => span.name)
				.filter((name) => name !== "redis-connect"),
		).toEqual([]);
	});
});
