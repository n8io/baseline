import { randomUUID } from "node:crypto";
import pg from "pg";
import { postgresLoggerDefault as logger } from "./postgres-logger-default.ts";
import type { PostgresClient } from "./postgres-pool.ts";

/** What `PostgresPool.listen` calls. */
export type PostgresListenHandlers = {
	/**
	 * The listener is connected, at the start and after every reconnect. What was sent while it was
	 * away is lost, so read here what it may have missed.
	 */
	onListen(): void;
	/** A `NOTIFY` on the channel, with its payload (`""` for none). */
	onMessage(payload: string): void;
};

/** An open listener. `close()` ends its connection; the pool's `destroy()` does too. */
export type PostgresListener = { close(): Promise<void> };

const heartbeatEveryMs = 10_000;
const queryTimeoutMs = 5_000;
const probeTimeoutMs = 1_000;

const reconnectDelayMs = (retry: number): number =>
	Math.min(30_000, 1_000 * 2 ** retry);

// Rejects unless a NOTIFY sent on another connection reaches `client`. PgBouncer in transaction mode
// accepts a LISTEN and then delivers nothing, so only this shows that the listener works.
const deliveryAssert = async (
	client: pg.Client,
	pgPool: PostgresClient,
): Promise<void> => {
	const probe = `probe_${randomUUID()}`;
	const heard = Promise.withResolvers<void>();
	client.on("notification", ({ channel }) => {
		if (channel === probe) {
			heard.resolve();
		}
	});
	await client.query(`LISTEN ${pg.escapeIdentifier(probe)}`);
	await pgPool.query("SELECT pg_notify($1, '')", [probe]);
	const timer = setTimeout(
		() =>
			heard.reject(
				new Error(
					"Postgres delivers no NOTIFY to this connection: PgBouncer in transaction mode does not support LISTEN, so connect to Postgres directly",
				),
			),
		probeTimeoutMs,
	);
	try {
		await heard.promise;
	} finally {
		clearTimeout(timer);
	}
	await client.query(`UNLISTEN ${pg.escapeIdentifier(probe)}`);
};

/**
 * Listens on `channel` with a connection of its own, outside the pool. Rejects when the first
 * connect fails or Postgres delivers nothing to it. Once open, it reconnects by itself for as long
 * as it takes, waiting up to 30 s between tries.
 */
export const postgresListenerOpen = async ({
	channel,
	config,
	handlers,
	pgPool,
}: {
	channel: string;
	config: pg.ClientConfig;
	handlers: PostgresListenHandlers;
	pgPool: PostgresClient;
}): Promise<PostgresListener> => {
	let closed = false;
	let current: pg.Client | undefined;
	let reconnectTimer: NodeJS.Timeout | undefined;

	const connect = async (): Promise<void> => {
		const client = new pg.Client({ ...config, query_timeout: queryTimeoutMs });
		current = client;
		// pg follows an error that loses the connection with "end", which is handled below.
		client.on("error", () => undefined);
		client.on("notification", (message) => {
			if (message.channel === channel) {
				handlers.onMessage(message.payload ?? "");
			}
		});
		try {
			await client.connect();
			await client.query(`LISTEN ${pg.escapeIdentifier(channel)}`);
			await deliveryAssert(client, pgPool);
		} catch (error) {
			await client.end();
			throw error;
		}
		// A server that went away without closing the socket answers no query: ending the client then
		// starts the reconnect.
		const heartbeat = setInterval(() => {
			client.query("SELECT 1").catch(() => client.end());
		}, heartbeatEveryMs);
		client.once("end", () => {
			clearInterval(heartbeat);
			if (!closed) {
				logger().warn(
					{ channel },
					"Postgres listener lost its connection; it reconnects by itself and misses what is sent until then",
				);
				reconnect(0);
			}
		});
		handlers.onListen();
	};

	const reconnect = (retry: number): void => {
		reconnectTimer = setTimeout(() => {
			connect().catch(() => {
				if (!closed) {
					reconnect(retry + 1);
				}
			});
		}, reconnectDelayMs(retry));
	};

	await connect();
	return {
		close: async () => {
			closed = true;
			clearTimeout(reconnectTimer);
			await current?.end();
		},
	};
};
