import {
	sharedConnectionSchemeAssert,
	sharedTimeLimit,
	sharedWarnThrottle,
} from "@n8io/baseline-shared";
import {
	createClient,
	type RedisClientOptions as NodeRedisClientOptions,
} from "redis";
import { redisLoggerDefault as logger } from "./redis-logger-default.ts";
import { redisReconnectDelay } from "./redis-reconnect-delay.ts";

// node-redis's own options for EVALSHA take mutable arrays.
type RedisEvalOptions = { arguments: string[]; keys: string[] };

/**
 * A Redis connection, as far as the cache store, the live hub, the Template's rate limiter and the
 * Project's shutdown use it: the commands they send and the lifecycle calls. Close it with `close()`; `await using` calls `close()`
 * when its block ends. A command outside this list goes through an adapter the Project builds on its
 * own connection, not through this type.
 */
export type RedisConnection = {
	close(): Promise<void>;
	connect(): Promise<unknown>;
	decr(key: string): Promise<number>;
	del(key: string): Promise<unknown>;
	destroy(): void;
	/** A second connection with the same settings, for a subscriber. */
	duplicate(): RedisConnection;
	evalSha(sha: string, options: RedisEvalOptions): Promise<unknown>;
	get(key: string): Promise<string | null>;
	on(event: "error" | "ready", listener: (err: unknown) => void): unknown;
	publish(channel: string, message: string): Promise<unknown>;
	scriptLoad(script: string): Promise<string>;
	set(
		key: string,
		value: string,
		options: { expiration: { type: "PX"; value: number } },
	): Promise<unknown>;
	subscribe(
		channel: string,
		listener: (message: string) => void,
	): Promise<unknown>;
	unsubscribe(
		channel: string,
		listener: (message: string) => void,
	): Promise<unknown>;
	/** The same connection whose commands reject once `signal` aborts. */
	withAbortSignal(signal: AbortSignal): RedisConnection;
};

/** What `redisClientCreate` resolves with: a connected {@link RedisConnection} that `await using` closes. */
export type RedisClient = RedisConnection & AsyncDisposable;

// The settings this Package decides, and where each is set instead.
const redisVendorOwnedKeys = {
	commandOptions: "this Package (1 s to send a command)",
	database: "url (redis://host/<database>)",
	password: "url (redis://user:password@host)",
	url: "url",
	username: "url (redis://user:password@host)",
} as const;
const redisVendorOwnedSocketKeys = {
	connectTimeout: "this Package (3 s)",
	host: "url",
	path: "url",
	port: "url",
	reconnectStrategy: "this Package (fail at startup, then retry for good)",
	tls: "url (rediss:// for TLS)",
} as const;

const redisConnectTimeoutMs = 3_000;
const redisWarnIntervalMs = 30_000;

/**
 * node-redis's own client settings, passed through as they are: `socket.ca`, `name`, `keyPrefix`
 * and the like. Outside this Package's contract: nothing here is tested, and moving off
 * node-redis deletes it. The keys the URL and this Package set are refused, and the ones that would
 * change the client's type are left out. Not exported from the Package: write the object inline in
 * `src/redis-open.ts`, where `redisClientCreate` takes it.
 */
type RedisClientVendorOptions = Omit<
	NodeRedisClientOptions,
	| keyof typeof redisVendorOwnedKeys
	| "functions"
	| "modules"
	| "RESP"
	| "scripts"
	| "typeMapping"
>;

/** What `redisClientCreate` takes; not node-redis's own `RedisClientOptions`, which `vendor` carries. */
export type RedisClientOptions = {
	/** redis:// or rediss:// (TLS). It may carry a user, a password and a database number. */
	url: string;
	/** Settings only node-redis has. */
	vendor?: RedisClientVendorOptions | null;
};

// Throws on a url that is not a Redis URL. The message names the scheme but never the URL, which
// may hold a password.
const redisUrlAssert = (url: string): void => {
	try {
		new URL(url);
	} catch {
		throw new TypeError("redisClientCreate: url is not a valid URL");
	}
	sharedConnectionSchemeAssert({
		caller: "redisClientCreate",
		name: "url",
		schemes: ["redis", "rediss"],
		// new URL ignores the whitespace around a URL, so the scheme check does too.
		value: url.trim(),
	});
};

// Throws on a vendor setting that the URL or this Package already decides.
const redisVendorAssert = ({
	url,
	vendor,
}: {
	url: string;
	vendor: RedisClientVendorOptions;
}): void => {
	const { password, username } = new URL(url);
	if ("credentialsProvider" in vendor && (password || username)) {
		throw new TypeError(
			"redisClientCreate: vendor.credentialsProvider is not allowed with a user or password in url: node-redis lets the URL win; set credentials in one place",
		);
	}
	const owned: [object, string, Record<string, string>][] = [
		[vendor, "vendor", redisVendorOwnedKeys],
		[vendor.socket ?? {}, "vendor.socket", redisVendorOwnedSocketKeys],
	];
	for (const [settings, path, keys] of owned) {
		for (const [key, owner] of Object.entries(keys)) {
			if (key in settings) {
				throw new TypeError(
					`redisClientCreate: ${path}.${key} is not allowed: it is set by ${owner}`,
				);
			}
		}
	}
};

/**
 * Opens the one Redis connection a process shares, and resolves once it is connected, so an
 * unreachable Redis stops startup within the 3 s connect timeout instead of retrying. After that a
 * dropped connection reconnects every min(retries × 100 ms, 2 s), for as long as it takes. One URL
 * fits a highly available Redis whose endpoint follows the primary (a managed one, or a proxy in
 * front of Sentinel); Sentinel or Cluster addressed directly is not supported. Rejects with
 * `TypeError` on a `url` that is not `redis://` or `rediss://`.
 */
export const redisClientCreate = (
	options: RedisClientOptions,
): Promise<RedisClient> => redisClientBuild(options);

/** `redisClientCreate` with its clock handed in, for tests that cannot wait 30 s. */
export const redisClientBuild = async (
	{ url, vendor }: RedisClientOptions,
	timing: { now?: () => number } = {},
): Promise<RedisClient> => {
	const settings = vendor ?? {};
	redisUrlAssert(url);
	redisVendorAssert({ url, vendor: settings });
	let connected = false;
	const redisClient = createClient({
		...settings,
		// node-redis drops this timer once a command is sent, so it only limits the wait to send.
		commandOptions: { timeout: 1_000 },
		socket: {
			...settings.socket,
			connectTimeout: redisConnectTimeoutMs,
			reconnectStrategy: (retries: number) =>
				connected
					? redisReconnectDelay({ random: Math.random, retries })
					: false,
		},
		url,
	});
	const errorThrottled = sharedWarnThrottle({
		intervalMs: redisWarnIntervalMs,
		now: timing.now ?? Date.now,
	});
	// node-redis exits the process on an unlistened error event. Never log the URL: it may carry
	// a password.
	redisClient.on("error", (err: unknown) => {
		errorThrottled((unlogged) => {
			logger().error(
				{ err, unlogged: unlogged || undefined },
				"Redis client error; the client reconnects, and commands fail until it does",
			);
		});
	});
	// connectTimeout bounds only the TCP connect; this also bounds a server that accepts and never
	// answers the handshake.
	try {
		await sharedTimeLimit({
			message: `Redis not ready within ${redisConnectTimeoutMs} ms`,
			ms: redisConnectTimeoutMs,
			work: () => redisClient.connect(),
		});
	} catch (err) {
		// A refused connect has closed the client already.
		if (redisClient.isOpen) redisClient.destroy();
		throw err;
	}
	connected = true;
	logger().info("Redis connected");
	return Object.assign(redisClient, {
		[Symbol.asyncDispose]: () => redisClient.close(),
	});
};
