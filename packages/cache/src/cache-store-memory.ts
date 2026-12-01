import type { CacheStore } from "./cache.ts";

/**
 * A store held in this process, for development and unit tests. It keeps
 * JSON like Redis does, so a value that does not survive the round trip
 * (a Date comes back as a string) fails the same way.
 */
export const cacheStoreMemoryCreate = (
	options: { now?: () => number } = {},
): CacheStore => {
	const now = options.now ?? Date.now;
	const entries = new Map<string, { expiresAt: number; json: string }>();

	const live = (key: string): string | undefined => {
		const entry = entries.get(key);
		if (entry === undefined) return undefined;
		if (entry.expiresAt <= now()) {
			entries.delete(key);
			return undefined;
		}
		return entry.json;
	};

	return {
		get: async (key) => live(key),
		set: async ({ json, key, ttlMs }) => {
			entries.set(key, { expiresAt: now() + ttlMs, json });
		},
		setIfAbsent: async ({ json, key, ttlMs }) => {
			if (live(key) !== undefined) return;
			entries.set(key, { expiresAt: now() + ttlMs, json });
		},
	};
};
