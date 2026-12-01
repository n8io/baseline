import { sharedBreakerCreate, sharedTimeLimit } from "@n8io/baseline-shared";
import type { CacheStore } from "./cache.ts";

// The part of a connected node-redis client the store uses.
type CacheRedisClient = {
	get(key: string): Promise<string | null>;
	set(
		key: string,
		value: string,
		options: {
			condition?: "NX";
			expiration: { type: "PX"; value: number };
		},
	): Promise<unknown>;
};

const cacheCommandTimeoutMs = 1000;

/** What `cacheStoreRedisCreate` takes. */
export type CacheStoreRedisOptions = {
	/** A connected node-redis client, such as one from `redisClientCreate` in `@n8io/baseline-redis`. */
	redisClient: CacheRedisClient;
	/** The clock for the breaker's cool-down, in ms. Defaults to `Date.now`; a test passes its own. */
	now?: () => number;
};

/**
 * A store on a shared Redis client; entries expire with Redis PX and `setIfAbsent` is `SET NX`.
 * Each call fails with a TimeoutError when Redis does not answer within 1 s. After 5 failures
 * in a row the store skips Redis for 5 s: calls fail at once with a `BreakerOpenError`, then one
 * probe decides whether to resume. Any connected node-redis client works.
 */
export const cacheStoreRedisCreate = ({
	now,
	redisClient,
}: CacheStoreRedisOptions): CacheStore => {
	const breaker = sharedBreakerCreate({ now: now ?? Date.now });
	const limit = <R>(work: () => Promise<R>): Promise<R> =>
		breaker.run(() =>
			sharedTimeLimit({
				message: `Redis did not answer within ${cacheCommandTimeoutMs} ms`,
				ms: cacheCommandTimeoutMs,
				work: work(),
			}),
		);
	const write = (
		{ json, key, ttlMs }: { json: string; key: string; ttlMs: number },
		condition?: "NX",
	) =>
		limit(() =>
			redisClient.set(key, json, {
				...(condition === undefined ? {} : { condition }),
				expiration: { type: "PX", value: ttlMs },
			}),
		);

	return {
		get: async (key) => (await limit(() => redisClient.get(key))) ?? undefined,
		set: async (entry) => {
			await write(entry);
		},
		setIfAbsent: async (entry) => {
			await write(entry, "NX");
		},
	};
};
