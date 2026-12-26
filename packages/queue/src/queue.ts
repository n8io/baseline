import { sharedIntegerAssert } from "@n8io/baseline-shared";
import { W3CTraceContextPropagator } from "@opentelemetry/core";
import { type ConstructorOptions, PgBoss } from "pg-boss";
import { queueDatabaseCreate } from "./queue-database-create.ts";
import { queueField } from "./queue-field.ts";
import { queueInboxPruneStart } from "./queue-inbox.ts";
import { queueLoggerDefault as logger } from "./queue-logger-default.ts";
import {
	queueOrderedBlockedKeyGiveUp,
	queueOrderedBlockedKeyRetry,
	queueOrderedBlockedKeysList,
} from "./queue-ordered.ts";
import { queueOrderedBlockedKeysWatch } from "./queue-ordered-blocked-keys-watch.ts";
import type { QueuePool } from "./queue-sql.ts";
import { queueStopOptions } from "./queue-stop-options.ts";

/** The key an Event failed on for good, as `Queue.blockedKeyRetry` and `blockedKeyGiveUp` take it. */
export type QueueBlockedKey = {
	/** The Consumer's queueName. */
	consumer: string;
	/** The Event key held back. */
	key: string;
};

/** The queue an entry point opens with `queueCreate`; close it with `close()`. */
export type Queue = {
	/**
	 * false only when this process's own poll loops are stuck, which a restart fixes. A poll that
	 * fails (Postgres is down or failing over) still counts as proof the loop runs, so an outage
	 * never reports a Worker dead. A poll must fail and not hang for that: give `pgPool` a query
	 * timeout well under a minute.
	 */
	isAlive(): boolean;
	/**
	 * The keys held back by an Event that failed for good, per Consumer (its queueName), since when,
	 * and from when (deleteAt) the queue's next sweep deletes that Event unless it is released first,
	 * so the key moves on without it. Empty when nothing is blocked. README, "Runbook: a blocked key", says when to release one and how.
	 */
	blockedKeys(): Promise<
		readonly (QueueBlockedKey & { deleteAt: Date; since: Date })[]
	>;
	/**
	 * Releases a blocked key by running its failed Event again, before the Events waiting behind
	 * it. true when it released the key; false when that Consumer has no blocked Event for the key.
	 */
	blockedKeyRetry(blocked: QueueBlockedKey): Promise<boolean>;
	/**
	 * Releases a blocked key by deleting its failed Event, so the key moves on without it; the copy
	 * in `<queueName>.dead` stays. true when it released the key; false as for blockedKeyRetry.
	 */
	blockedKeyGiveUp(blocked: QueueBlockedKey): Promise<boolean>;
	/**
	 * Stops the Consumers and the cron pass and waits up to 15 s for running jobs. It leaves the
	 * pool open: the entry point closes it after.
	 */
	close(): Promise<void>;
	/** Calls close(), so `await using` closes the queue when its block ends. */
	[Symbol.asyncDispose](): Promise<void>;
};

/** Every pg-boss table, function and queue lives in this Postgres schema, beside queue.inbox. */
export const queueSchema = "queue";

// A Worker none of whose polls has ended, in a fetch or in an error, for this long is reported
// dead to /livez.
const queueHeartbeatLimitMs = 60_000;

// Events and Schedule runs one process has under way at once unless queueCreate is told otherwise.
const queueConcurrencyDefault = 4;

const queueBosses = new WeakMap<Queue, PgBoss>();
const queueConcurrencies = new WeakMap<Queue, number>();

/**
 * How many jobs the Queue's process may run at once, for the other modules of this Package only.
 */
export const queueConcurrencyGet = (queue: Queue): number =>
	queueConcurrencies.get(queue) ?? queueConcurrencyDefault;

/**
 * The pg-boss instance behind a Queue, for the other modules of this Package only. `caller` is the
 * public function that was given the Queue, named in the error for one that queueCreate did not make.
 */
export const queueBossGet = (queue: Queue, caller: string): PgBoss => {
	const boss = queueBosses.get(queue);
	if (boss === undefined) {
		throw new TypeError(`${caller}: queue must come from queueCreate`);
	}
	return boss;
};

// pg-boss settings a `vendor` option may not carry, and why.
const queueSetsItself = "queueCreate sets it itself";
const queueRunsOnPool = "the queue runs on pgPool; set it on the pool";
const queueMigrateOnly = "it only acts in queueMigrate";
const queueUnsupported = "the queue does not support it";
type QueueOwnedKey =
	| "__test__enableSpies"
	| "allowSchemaCaseVariant"
	| "application_name"
	| "backend"
	| "bamIntervalSeconds"
	| "clock"
	| "connectionString"
	| "connectionTimeoutMillis"
	| "createSchema"
	| "database"
	| "db"
	| "host"
	| "max"
	| "migrate"
	| "notifyHeartbeatIntervalMs"
	| "notifyHeartbeatTimeoutMs"
	| "notifyKeepAliveInitialDelayMs"
	| "openTelemetry"
	| "options"
	| "password"
	| "port"
	| "schedule"
	| "schema"
	| "ssl"
	| "supervise"
	| "useListenNotify"
	| "user";
const queueOwnedKeys: Record<QueueOwnedKey, string> = {
	// biome-ignore lint/style/useNamingConvention: pg-boss's own option name
	__test__enableSpies: queueUnsupported,
	allowSchemaCaseVariant: queueMigrateOnly,
	application_name: queueRunsOnPool,
	backend: queueUnsupported,
	bamIntervalSeconds: queueMigrateOnly,
	clock: queueUnsupported,
	connectionString: queueRunsOnPool,
	connectionTimeoutMillis: queueRunsOnPool,
	createSchema: queueMigrateOnly,
	database: queueRunsOnPool,
	db: queueSetsItself,
	host: queueRunsOnPool,
	max: queueRunsOnPool,
	migrate: queueSetsItself,
	notifyHeartbeatIntervalMs: queueUnsupported,
	notifyHeartbeatTimeoutMs: queueUnsupported,
	notifyKeepAliveInitialDelayMs: queueUnsupported,
	openTelemetry: queueSetsItself,
	options: queueRunsOnPool,
	password: queueRunsOnPool,
	port: queueRunsOnPool,
	schedule: queueSetsItself,
	schema: queueSetsItself,
	ssl: queueRunsOnPool,
	supervise: queueSetsItself,
	useListenNotify: queueSetsItself,
	user: queueRunsOnPool,
};

/**
 * pg-boss's own settings, passed through as they are: its intervals, warnings and retention.
 * Outside this Package's contract: nothing here is tested, and moving off pg-boss deletes it.
 * Connection settings and the keys queueCreate sets are refused. Not exported from the Package:
 * write the object inline in `src/queue-open.ts`, where `queueCreate` takes it.
 */
type QueueVendorOptions = Omit<ConstructorOptions, QueueOwnedKey>;

/** What `queueCreate` takes. */
export type QueueOptions = {
	/**
	 * How many Events and Schedule runs a Worker has under way at once, across all its Consumers
	 * and Schedules. Default 4. Each holds a connection of `pgPool` while it runs, so keep it below
	 * the pool's size.
	 */
	concurrency?: number | null;
	/** The pool every query of the queue runs on; the entry point closes it after the queue. */
	pgPool: QueuePool;
	/**
	 * `"publisher"` (the Server) only sends: it runs no Consumers, no maintenance, no cron pass and
	 * no Inbox pruning, and `isAlive()` is always true. `"worker"` runs all of them.
	 */
	role: "publisher" | "worker";
	/** Settings only pg-boss has, such as `monitorIntervalSeconds`. */
	vendor?: QueueVendorOptions | null;
};

/**
 * Starts pg-boss on the shared pool. A publisher (the Server) only sends: it runs no workers, no
 * maintenance and no cron pass. A Worker runs maintenance, cron and the Package's Inbox pruning.
 * Throws a TypeError at the call on a `role` that is neither, a `concurrency` that is not a positive
 * integer, or a `vendor` key the queue sets itself or that sits on `pgPool`. It rejects with an
 * Error, "the queue schema is missing in this database: run queueMigrate (pnpm migrate)", when
 * queueMigrate has not run against the database, or one saying the schema is older than this
 * release when it has not run since an upgrade. Both carry `code` "QUEUE_MIGRATE_NEEDED", which the
 * logger keeps though it keeps no message, and queueCreate logs the fix before it rejects.
 */
export const queueCreate = async (options: QueueOptions): Promise<Queue> => {
	const { pgPool, role } = options;
	if (role !== "publisher" && role !== "worker") {
		throw new TypeError(
			`queueCreate: role must be "publisher" or "worker", found ${JSON.stringify(role)}`,
		);
	}
	const concurrency = options.concurrency ?? queueConcurrencyDefault;
	const vendor = options.vendor ?? {};
	sharedIntegerAssert({
		caller: "queueCreate",
		min: 1,
		name: "concurrency",
		value: concurrency,
	});
	for (const [key, reason] of Object.entries(queueOwnedKeys)) {
		if (key in vendor) {
			throw new TypeError(
				`queueCreate: vendor.${key} is not allowed: ${reason}`,
			);
		}
	}
	const worker = role === "worker";
	const boss = new PgBoss({
		...vendor,
		db: queueDatabaseCreate(pgPool),
		migrate: false,
		openTelemetry: {
			propagateContext: true,
			// Trace context only: baggage never reaches the job table.
			propagator: new W3CTraceContextPropagator(),
		},
		schedule: worker,
		schema: queueSchema,
		supervise: worker,
		useListenNotify: worker && pgPool.listen !== undefined,
	});
	// pg-boss reports background failures (a poll, maintenance) as events; unhandled, they would
	// crash the process.
	boss.on("error", queueErrorHandleCreate(boss));
	boss.on("warning", (warning) => {
		logger().warn({ queueWarning: warning.data }, warning.message);
	});
	try {
		await boss.start();
	} catch (error) {
		// pg-boss's own message names no fix.
		const migrateNeeded = queueMigrateNeededOf(error);
		if (migrateNeeded !== null) {
			// The logger keeps no message, so the process says the fix itself, and the Error carries a
			// code the logger does keep.
			logger().error(
				{ err: migrateNeeded },
				"Queue start failed: the queue schema is missing or out of date; the process exits, so run queueMigrate (pnpm migrate) before the Server and Worker start",
			);
			throw migrateNeeded;
		}
		throw error;
	}
	try {
		const queue = await queueStarted(boss, worker);
		queueConcurrencies.set(queue, concurrency);
		logger().info({ concurrency, role }, "Queue started");
		return queue;
	} catch (error) {
		// A half-started worker would keep polling the pool with nothing left to stop it.
		await boss.stop({ graceful: false });
		throw error;
	}
};

// What queueCreate's Error carries as `code` when queueMigrate has not run for this release.
const queueMigrateNeededCode = "QUEUE_MIGRATE_NEEDED";

const queueMigrateNeededMessages = new Map([
	[
		"pg-boss is not installed",
		"the queue schema is missing in this database: run queueMigrate (pnpm migrate)",
	],
	[
		"pg-boss database requires migrations",
		"pg-boss database requires migrations: the queue schema is older than this release in this database; run queueMigrate (pnpm migrate)",
	],
]);

// The Error queueCreate rejects with when pg-boss refuses to start for want of queueMigrate, or null
// for any other failure.
const queueMigrateNeededOf = (error: unknown): Error | null => {
	const message =
		error instanceof Error
			? queueMigrateNeededMessages.get(error.message)
			: undefined;
	return message === undefined
		? null
		: Object.assign(new Error(message, { cause: error }), {
				code: queueMigrateNeededCode,
			});
};

// pg-boss's code for a poll of a queue that is no longer there.
const queueGoneCode = "PGBOSS_QUEUE_NOT_FOUND";

/**
 * pg-boss hands most background failures over as plain objects, which a logger and error tracking
 * print without a message or a stack: each becomes an Error with the same message, stack and
 * code, and what pg-boss sent as its cause.
 */
export const queueErrorWrap = (error: unknown): Error => {
	if (error instanceof Error) {
		return error;
	}
	const code = queueField(error, "code");
	const message = queueField(error, "message");
	const stack = queueField(error, "stack");
	const wrapped: Error & { code?: unknown } = new Error(
		typeof message === "string"
			? message
			: "Queue error; the queue keeps polling and logs this at most once per 30 s",
		{ cause: error },
	);
	if (typeof stack === "string") {
		wrapped.stack = stack;
	}
	if (code !== undefined) {
		wrapped.code = code;
	}
	return wrapped;
};

// How often one queue's failures are logged. During a Postgres outage every poll of every Worker
// fails, every 2 s; the first failure says so and the rest add nothing.
const queueErrorLogEveryMs = 30_000;

// Logs what pg-boss reports in the background. A worker whose queue is gone (queueMigrate removed
// it under a process that still works it) stops polling it and says so once, instead of failing
// the same poll until the process restarts.
const queueErrorHandleCreate = (boss: PgBoss) => {
	const loggedAt = new Map<string, number>();
	return (error: unknown): void => {
		const code = queueField(error, "code");
		const queue = queueField(error, "queue");
		const name = typeof queue === "string" ? queue : undefined;
		if (code === queueGoneCode && name !== undefined) {
			logger().warn(
				{ queue: name },
				"Queue was removed; this worker stops polling it",
			);
			boss.offWork(name, { wait: false }).catch((err: unknown) => {
				logger().warn(
					{ err },
					"Queue worker could not stop polling a removed queue; it keeps raising errors until it restarts",
				);
			});
			return;
		}
		const now = Date.now();
		if (
			now - (loggedAt.get(name ?? "") ?? -queueErrorLogEveryMs) <
			queueErrorLogEveryMs
		) {
			return;
		}
		loggedAt.set(name ?? "", now);
		logger().error(
			{
				err: queueErrorWrap(error),
				...(name !== undefined && { queue: name }),
			},
			"Queue error; the queue keeps polling and logs this at most once per 30 s",
		);
	};
};

const queueStarted = async (boss: PgBoss, worker: boolean): Promise<Queue> => {
	const startedAt = Date.now();
	let blockedKeysWatchStop = (): void => undefined;
	const close = (): Promise<void> => {
		blockedKeysWatchStop();
		return boss.stop(queueStopOptions);
	};
	const queue: Queue = {
		blockedKeyGiveUp: (blocked) => queueOrderedBlockedKeyGiveUp(boss, blocked),
		blockedKeyRetry: (blocked) => queueOrderedBlockedKeyRetry(boss, blocked),
		blockedKeys: () => queueOrderedBlockedKeysList(boss),
		close,
		isAlive: () => {
			if (!worker) {
				return true;
			}
			// Every poll that ends stamps its worker: lastFetchedOn when it fetched, empty or not, and
			// lastErrorOn when it failed. A poll that hangs stamps neither.
			const heartbeat = Math.max(
				startedAt,
				...boss
					.getWipData()
					.flatMap((wip) => [wip.lastFetchedOn ?? 0, wip.lastErrorOn ?? 0]),
			);
			return Date.now() - heartbeat < queueHeartbeatLimitMs;
		},
		[Symbol.asyncDispose]: close,
	};
	queueBosses.set(queue, boss);
	if (worker) {
		await queueInboxPruneStart(boss);
		blockedKeysWatchStop = queueOrderedBlockedKeysWatch(boss);
	}
	return queue;
};
