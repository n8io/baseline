import {
	sharedConnectionUrlAssert,
	sharedIntegerAssert,
	sharedTimerMaxMs,
} from "@n8io/baseline-shared";
import pg from "pg";
import {
	type PostgresListener,
	type PostgresListenHandlers,
	postgresListenerOpen,
} from "./postgres-listener-open.ts";
import { postgresLoggerDefault as logger } from "./postgres-logger-default.ts";
import {
	type PostgresVendorOwnedKey,
	postgresVendorAssert,
} from "./postgres-vendor-assert.ts";

/**
 * Anything that runs SQL on Postgres: the pool, or the client of an open transaction. For a
 * Drizzle query, wrap it with `postgresDatabaseCreate`.
 */
// mutable: pg-boss types the rows of a query as a mutable array, and the queue hands it this as is.
export type PostgresClient = {
	query<Row = unknown>(
		text: string,
		values?: readonly unknown[],
	): Promise<{ rowCount: number | null; rows: Row[] }>;
};

/**
 * The connection `postgresTransactionRun` checks out of its pool: a client that also reports its
 * errors and goes back to the pool.
 */
export type PostgresTransactionRunConnection = PostgresClient & {
	off(event: "error", listener: (error: Error) => void): unknown;
	on(event: "error", listener: (error: Error) => void): unknown;
	/** Pass `true` to close the connection instead of keeping it. */
	release(discard?: boolean): void;
};

/** The pool `postgresTransactionRun` checks a connection out of: a `PostgresPool` fits. */
export type PostgresTransactionRunPool = {
	connect(): Promise<PostgresTransactionRunConnection>;
};

/**
 * The process's Postgres connection pool. Close it with `end()`, which waits for every connection
 * a caller holds; `await using` calls `end()` when its block ends.
 */
export type PostgresPool = PostgresClient &
	PostgresTransactionRunPool &
	AsyncDisposable & {
		/**
		 * Closes every connection now, one a caller still holds included, and refuses new ones. For a
		 * shutdown past its cutoff: a held connection's query rejects instead of holding `end()` open.
		 */
		destroy(): Promise<void>;
		end(): Promise<void>;
		/**
		 * Calls `onMessage` for each `NOTIFY` on `channel`, on one connection of its own beside the
		 * pool's `max`, which reconnects by itself. Close the listener before `end()`, which leaves it
		 * open. Rejects when the first connect fails, or when Postgres delivers nothing to it, as behind
		 * PgBouncer in transaction mode.
		 */
		listen(
			channel: string,
			handlers: PostgresListenHandlers,
		): Promise<PostgresListener>;
	};

/**
 * pg's own pool settings, passed through as they are. Outside this Package's contract: nothing
 * here is tested, and moving off pg deletes it. The keys the named options and the URL set are
 * refused. Not exported from the Package: write the object inline in `src/connections.ts`, where
 * `postgresPoolCreate` takes it.
 */
type PostgresPoolVendorOptions = Omit<
	pg.PoolConfig,
	PostgresVendorOwnedKey | "max" | "query_timeout"
>;

/** What `postgresPoolCreate` takes. */
export type PostgresPoolOptions = {
	/** The Postgres URL, `postgres://` or `postgresql://`. */
	databaseUrl: string;
	/** How long a connect may take. Default 3 s. */
	connectTimeoutMs?: number | null;
	/** The most connections the pool opens. Default 10. */
	max?: number | null;
	/**
	 * How long one query may run. Default 15 s. Unlike every other option, `null` does not mean the
	 * default: it turns the limit off. Postgres itself cancels the query (`statement_timeout`) and
	 * the pool keeps the connection; a driver timer 1 s later ends a query whose server went away.
	 */
	queryTimeoutMs?: number | null;
	/** Settings only pg has, such as `ssl` or `idleTimeoutMillis`. */
	vendor?: PostgresPoolVendorOptions | null;
};

/**
 * The process's one Postgres pool. pg 8.23 ignores `?connect_timeout=` in the URL, so the
 * settings live here. Throws a TypeError at the call on a `databaseUrl` that is not a Postgres URL,
 * a `vendor` key the named options or the URL already set, a `connectTimeoutMs`, `max` or
 * `queryTimeoutMs` that is not a positive integer, or a duration over 2147483647.
 */
export const postgresPoolCreate = (
	options: PostgresPoolOptions,
): PostgresPool => {
	const { databaseUrl, queryTimeoutMs = 15_000 } = options;
	const connectTimeoutMs = options.connectTimeoutMs ?? 3_000;
	const max = options.max ?? 10;
	const vendor = options.vendor ?? {};
	sharedConnectionUrlAssert(databaseUrl, "postgresPoolCreate");
	postgresVendorAssert({
		caller: "postgresPoolCreate",
		databaseUrl,
		owned: { max: "max", query_timeout: "queryTimeoutMs" },
		vendor,
	});
	sharedIntegerAssert({
		caller: "postgresPoolCreate",
		max: sharedTimerMaxMs,
		min: 1,
		name: "connectTimeoutMs",
		value: connectTimeoutMs,
	});
	sharedIntegerAssert({
		caller: "postgresPoolCreate",
		min: 1,
		name: "max",
		value: max,
	});
	if (queryTimeoutMs !== null) {
		sharedIntegerAssert({
			caller: "postgresPoolCreate",
			max: sharedTimerMaxMs,
			min: 1,
			name: "queryTimeoutMs",
			value: queryTimeoutMs,
		});
	}
	const config = {
		// Probe an idle connection after 10 s, not the OS default of about 2 hours, so a dead peer shows.
		keepAlive: true,
		keepAliveInitialDelayMillis: 10_000,
		...vendor,
		connectionString: databaseUrl,
		connectionTimeoutMillis: connectTimeoutMs,
		// A transaction a caller leaves open holds its locks and a pool slot: Postgres ends it.
		idle_in_transaction_session_timeout: 30_000,
		...(queryTimeoutMs === null
			? {}
			: {
					// Postgres cancels the query itself, so it stops using the server and the connection stays good.
					statement_timeout: queryTimeoutMs,
					// The driver's own timer, a second later: it ends a query whose server went away without closing the socket.
					query_timeout: Math.min(queryTimeoutMs + 1_000, sharedTimerMaxMs),
				}),
	};
	const pgPool = new pg.Pool({ ...config, max });
	// pg re-emits idle-client errors on the pool; without a listener Node exits.
	pgPool.on("error", (error) => {
		logger().error(
			{ err: error },
			"Postgres idle client error; the pool drops that connection and opens a new one on demand",
		);
	});
	// Never log the URL: it carries the password.
	logger().info(
		{ connectTimeoutMs, max, queryTimeoutMs },
		"Postgres pool created",
	);
	const open = new Set<pg.PoolClient>();
	pgPool.on("connect", (client) => {
		open.add(client);
		client.once("end", () => open.delete(client));
	});
	const listeners = new Set<PostgresListener>();
	const listen = async (
		channel: string,
		handlers: PostgresListenHandlers,
	): Promise<PostgresListener> => {
		const listener = await postgresListenerOpen({
			channel,
			config,
			handlers,
			pgPool,
		});
		listeners.add(listener);
		return {
			close: () => {
				listeners.delete(listener);
				return listener.close();
			},
		};
	};
	const destroy = async (): Promise<void> => {
		const ended = [...open].map(
			(client) =>
				new Promise<void>((resolve) => {
					client.once("end", () => resolve());
					client.end();
				}),
		);
		// Stops new checkouts. Its own promise waits for held connections, so it is not awaited.
		pgPool.end().catch((err: unknown) => {
			logger().warn(
				{ err },
				"Postgres pool did not end cleanly; shutdown goes on without waiting for it",
			);
		});
		await Promise.all([
			...ended,
			...[...listeners].map((listener) => listener.close()),
		]);
	};
	return Object.assign(pgPool, {
		[Symbol.asyncDispose]: () => pgPool.end(),
		destroy,
		listen,
	});
};
