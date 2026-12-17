// A rate limit store on Redis, so every Server instance counts together. `pnpm piece-remove redis`
// deletes this file.
import { loggerCreate } from "@n8io/baseline-logger";
import type { RedisConnection } from "@n8io/baseline-redis";
import { sharedWarnThrottle } from "@n8io/baseline-shared";
import { MemoryStore, RedisStore, type Store } from "hono-rate-limiter";

const logger = loggerCreate();

// Redis down must not take the API down with it, and must not lift the limit either: /auth/* is the
// brute-force guard. A failed command is answered by a MemoryStore in this process, which counts per
// instance (so up to N times the limit across N instances, never unlimited), and logs at most once
// a minute. When Redis answers again the shared count takes over.
export const rateLimitStoreRedisCreate = ({
	prefix,
	redis,
}: {
	prefix: string;
	redis: Pick<RedisConnection, "decr" | "del" | "evalSha" | "scriptLoad">;
}): Store => {
	const store = new RedisStore({
		client: {
			decr: (key) => redis.decr(key),
			del: async (key) => Number(await redis.del(key)),
			// node-redis names it evalSha and takes the arguments as an object; the store's are strings.
			// biome-ignore lint/complexity/useMaxParams: hono-rate-limiter fixes the shape of `evalsha`.
			evalsha: async (sha, keys, args) =>
				(await redis.evalSha(sha, {
					arguments: args.map(String),
					keys,
				})) as never,
			scriptLoad: (script) => redis.scriptLoad(script),
		},
		prefix,
	});
	const local = new MemoryStore();
	const warnThrottled = sharedWarnThrottle({
		intervalMs: 60_000,
		now: Date.now,
	});
	const failed = (err: unknown): void => {
		warnThrottled((unlogged) => {
			logger.warn(
				{ err, unlogged },
				"Rate limit store failed; limiting per process until it answers",
			);
		});
	};
	return {
		decrement: async (key) => {
			try {
				await store.decrement(key);
			} catch (err) {
				failed(err);
				local.decrement(key);
			}
		},
		increment: async (key) => {
			try {
				return await store.increment(key);
			} catch (err) {
				failed(err);
				return local.increment(key);
			}
		},
		init: (options) => {
			local.init(options);
			store.init(options);
		},
		prefix,
		resetKey: async (key) => {
			try {
				await store.resetKey(key);
			} catch (err) {
				failed(err);
			}
			// A reset also clears the local count, which may hold hits from while Redis was down.
			local.resetKey(key);
		},
	};
};
