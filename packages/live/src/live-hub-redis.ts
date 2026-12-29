import {
	sharedBreakerCreate,
	sharedPromiseIgnoreFailure,
	sharedTimeLimit,
	sharedWarnThrottle,
} from "@n8io/baseline-shared";
import { type LiveHub, liveHubCreate } from "./live-hub.ts";
import { liveLoggerDefault as logger } from "./live-logger-default.ts";

// The part of a connected node-redis client the hub uses.
type LiveRedisClient = {
	close(): Promise<unknown>;
	connect(): Promise<unknown>;
	destroy(): void;
	duplicate(): LiveRedisClient;
	on(event: "error" | "ready", listener: (err: unknown) => void): unknown;
	publish(channel: string, message: string): Promise<unknown>;
	subscribe(
		channel: string,
		listener: (message: string) => void,
	): Promise<unknown>;
	unsubscribe(
		channel: string,
		listener: (message: string) => void,
	): Promise<unknown>;
	/** The same client whose commands reject once `signal` aborts. */
	withAbortSignal(signal: AbortSignal): LiveRedisClient;
};

const liveConnectTimeoutMs = 3000;
const liveCommandTimeoutMs = 1000;
const liveWarnIntervalMs = 30_000;

/** What `liveHubRedisCreate` takes. */
export type LiveHubRedisOptions = {
	/** A connected node-redis client, such as one from `redisClientCreate` in `@n8io/baseline-redis`. */
	redisClient: LiveRedisClient;
	/** The clock the send breaker and the log throttles read. Tests pass a fake one. Default `Date.now`. */
	now?: () => number;
};

/**
 * Publishes to Redis channel `live:<channel>`, so every instance's streams get
 * the update. The subscriber connection, a duplicate of `redisClient`, opens
 * with the first stream; a Worker that only sends never opens it. Redis pub/sub
 * does not replay, so each time that connection comes back every open stream
 * is told to resync. Any connected node-redis client works. After 5 failed
 * sends in a row, sends skip Redis for 5 s, then one probe decides whether to
 * resume, so an outage does not add a wait to every change.
 */
export const liveHubRedisCreate = ({
	now,
	redisClient,
}: LiveHubRedisOptions): LiveHub => {
	let subscriber: Promise<LiveRedisClient> | undefined;
	let resync = (): void => {};
	const clock = now ?? Date.now;
	const publishBreaker = sharedBreakerCreate({ now: clock });
	const errorThrottled = sharedWarnThrottle({
		intervalMs: liveWarnIntervalMs,
		now: clock,
	});

	const subscriberConnect = async (): Promise<LiveRedisClient> => {
		const connection: LiveRedisClient = redisClient.duplicate();
		// node-redis exits the process on an unlistened error event.
		connection.on("error", (err: unknown) => {
			errorThrottled((unlogged) => {
				logger().error(
					{ err, unlogged: unlogged || undefined },
					"Redis live subscriber error; the connection reconnects and streams may miss updates meanwhile",
				);
			});
		});
		try {
			await sharedTimeLimit({
				message: `Redis not reachable within ${liveConnectTimeoutMs} ms`,
				ms: liveConnectTimeoutMs,
				work: () => connection.connect(),
			});
		} catch (err) {
			connection.destroy();
			throw err;
		}
		// Listened for only now, so it fires on a reconnect. node-redis has resubscribed by then.
		connection.on("ready", () => {
			resync();
		});
		return connection;
	};

	const subscriberGet = (): Promise<LiveRedisClient> => {
		if (subscriber === undefined) {
			const connecting = subscriberConnect();
			subscriber = connecting;
			// The next stream tries again.
			connecting.catch(() => {
				if (subscriber === connecting) subscriber = undefined;
			});
		}
		return subscriber;
	};

	return liveHubCreate(
		{
			close: async () => {
				const connection =
					subscriber === undefined
						? undefined
						: await sharedPromiseIgnoreFailure({
								promise: subscriber,
								reason:
									"a failed connect was already thrown to every stream that asked for it, so close only skips it",
							});
				await connection?.close();
			},
			resyncListen: (listener) => {
				resync = listener;
			},
			publish: async (channel, message) => {
				await publishBreaker.run(() =>
					sharedTimeLimit({
						message: `Redis did not answer within ${liveCommandTimeoutMs} ms`,
						ms: liveCommandTimeoutMs,
						work: (signal) =>
							redisClient
								.withAbortSignal(signal)
								.publish(`live:${channel}`, message),
					}),
				);
			},
			subscribe: async (channel, deliver) => {
				const connection = await subscriberGet();
				try {
					await sharedTimeLimit({
						message: `Redis did not answer within ${liveCommandTimeoutMs} ms`,
						ms: liveCommandTimeoutMs,
						work: () => connection.subscribe(`live:${channel}`, deliver),
					});
				} catch (err) {
					// A late SUBSCRIBE would deliver twice once the next stream retries.
					connection
						.unsubscribe(`live:${channel}`, deliver)
						.catch((unsubscribeErr: unknown) => {
							logger().warn(
								{ err: unsubscribeErr },
								"Live hub could not undo a late subscribe; the next stream may deliver an update twice",
							);
						});
					throw err;
				}
			},
		},
		{ now: clock },
	);
};
