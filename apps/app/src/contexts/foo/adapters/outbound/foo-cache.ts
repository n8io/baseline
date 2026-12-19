import { type CacheStore, cacheCreate } from "@n8io/baseline-cache";
import { sharedPromiseIgnoreFailure } from "@n8io/baseline-shared";
import { z } from "zod";
import { Foo } from "../../domain/foo.ts";

// Foo as the cache reads it back: JSON turns dates into strings, so they are coerced back.
// With Foo itself every read would fail the parse and miss.
export const fooCacheSchema = Foo.extend({
	createdAt: z.coerce.date(),
	updatedAt: z.coerce.date(),
	archivedAt: z.coerce.date().nullable(),
});

// The foo cache on a store: the one place its key, prefix and schema are set, for the real ports
// and the memory ones. `fill` starts the write and returns at once, so a slow store never holds a
// response; the write is tracked, and `settled` resolves when every started fill is done. A fill
// never rejects: the cache logs and counts a store error, and a bad value is a miss.
export const fooCacheCreate = (store: CacheStore) => {
	const cache = cacheCreate(store, {
		keyOf: (foo) => foo.id,
		prefix: "foo",
		schema: fooCacheSchema,
	});
	const pending = new Set<Promise<void>>();
	return {
		fill: (foo: Foo): void => {
			// A store error is logged inside the cache; the catch keeps a "throw" option from ever
			// leaving an unhandled rejection behind a fill nobody awaits.
			const write = sharedPromiseIgnoreFailure({
				promise: cache.fill(foo),
				reason: "the cache already logged the store error",
			}).finally(() => pending.delete(write));
			pending.add(write);
		},
		get: cache.get,
		invalidate: cache.invalidate,
		settled: async (): Promise<void> => {
			await Promise.allSettled([...pending]);
		},
	};
};
