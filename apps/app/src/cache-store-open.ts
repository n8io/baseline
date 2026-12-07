// The cache store for an entry point: on Redis, or in memory for memory://. The only file that
// picks the cache's backend; a bounded context takes the store it is given.
// `pnpm piece-remove cache` deletes this file.
import {
	type CacheStore,
	cacheStoreMemoryCreate,
	cacheStoreRedisCreate,
} from "@n8io/baseline-cache";
import type { RedisClient } from "@n8io/baseline-redis";
import type { ShutdownStep } from "@n8io/baseline-shutdown";

// With `enabled` false the store keeps nothing: every get misses. The Server on memory:// has no
// Worker, and a change clears the cache through its Event on the Worker, so a cached read there
// could never be cleared.
// The store, plus a shutdown step that waits for the writes it has started. A fill is not
// awaited by its request, so without the step a write could land on a closed Redis client.
export const cacheStoreOpen = ({
	enabled,
	redis,
}: {
	enabled: boolean;
	redis: RedisClient | "memory";
}): { cacheStore: CacheStore; step: ShutdownStep } => {
	const store =
		redis === "memory"
			? cacheStoreMemoryCreate()
			: cacheStoreRedisCreate({ redisClient: redis });
	const unused: CacheStore = {
		get: async () => undefined,
		set: async () => undefined,
		setIfAbsent: async () => undefined,
	};
	const pending = new Set<Promise<void>>();
	const tracked = (write: Promise<void>): Promise<void> => {
		const done = write.finally(() => pending.delete(done));
		pending.add(done);
		return done;
	};
	return {
		cacheStore: enabled
			? {
					get: store.get,
					set: (entry) => tracked(store.set(entry)),
					setIfAbsent: (entry) => tracked(store.setIfAbsent(entry)),
				}
			: unused,
		step: {
			close: async () => {
				await Promise.allSettled([...pending]);
			},
			name: "cache-writes",
		},
	};
};
