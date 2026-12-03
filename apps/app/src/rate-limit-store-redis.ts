// A rate limit store on Redis, so every Server instance counts together. `pnpm piece-remove redis`
// deletes this file.
import { loggerCreate } from "@n8io/baseline-logger";
import type { RedisConnection } from "@n8io/baseline-redis";
import { sharedWarnThrottle } from "@n8io/baseline-shared";
import { RedisStore, type Store } from "hono-rate-limiter";

const logger = loggerCreate();

// Redis down must not take the API down with it: a failed count lets the request through (and logs
// at most once a minute), a failed undo is dropped.
export const rateLimitStoreRedisCreate = ({
	prefix,
	redis,
}: {
	prefix: string;
	redis: RedisConnection;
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
	const warnThrottled = sharedWarnThrottle({
		intervalMs: 60_000,
		now: Date.now,
	});
	const failed = (err: unknown): void => {
		warnThrottled((unlogged) => {
			logger.warn(
				{ err, unlogged },
				"Rate limit store failed; letting requests through",
			);
		});
	};
	let windowMs = 60_000;
	return {
		decrement: async (key) => {
			try {
				await store.decrement(key);
			} catch (err) {
				failed(err);
			}
		},
		increment: async (key) => {
			try {
				return await store.increment(key);
			} catch (err) {
				failed(err);
				return { resetTime: new Date(Date.now() + windowMs), totalHits: 0 };
			}
		},
		init: (options) => {
			windowMs = options.windowMs;
			store.init(options);
		},
		prefix,
		resetKey: async (key) => {
			try {
				await store.resetKey(key);
			} catch (err) {
				failed(err);
			}
		},
	};
};
