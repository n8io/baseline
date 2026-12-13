import { expect } from "vitest";
import type { Cache } from "./cache.ts";

/** Expects `get` to answer a miss and `fill` and `invalidate` to resolve, as a cache does over a store that is down. */
export const cacheTestStoreFailingExpect = async (
	cache: Cache<string>,
): Promise<void> => {
	expect(await cache.get("foo_1")).toBeUndefined();
	// mutates: the cache is the test's own, and filling it is what is checked.
	expect(await cache.fill("foo_1", "First")).toBeUndefined();
	expect(await cache.invalidate("foo_1")).toBeUndefined();
};
