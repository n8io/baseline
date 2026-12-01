import type { StandardSchemaV1 } from "@standard-schema/spec";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { type CacheStore, cacheCreate } from "./index.ts";

const Foo = z.object({ id: z.string(), name: z.string() });
type Foo = z.infer<typeof Foo>;

// A Standard Schema from no library, answering with a Promise as the spec allows.
const nameSchema: StandardSchemaV1<unknown, string> = {
	"~standard": {
		validate: async (value) =>
			typeof value === "string"
				? { value }
				: { issues: [{ message: "Expected text" }] },
		vendor: "test",
		version: 1,
	},
};

/**
 * The behaviour a Cache must have on every store. `wait` moves time forward:
 * fake timers for memory, a real sleep for Redis.
 */
export const cacheStoreContract = (
	store: () => CacheStore,
	wait: (ms: number) => Promise<void>,
): void => {
	describe("cache store contract", () => {
		const prefix = `test-${crypto.randomUUID()}`;
		const foo: Foo = { id: "foo_1", name: "First" };
		// A prefix no other test has used: a fill does not replace what an earlier test left.
		const fresh = (): string => `${prefix}-${crypto.randomUUID()}`;

		it("a missing id is a miss", async () => {
			const cache = cacheCreate(store(), { prefix: fresh(), schema: Foo });
			expect(await cache.get("foo_missing")).toBeUndefined();
		});

		it("fill then get returns the parsed value", async () => {
			const cache = cacheCreate(store(), { prefix: fresh(), schema: Foo });
			await cache.fill(foo.id, foo);
			expect(await cache.get(foo.id)).toEqual(foo);
		});

		it("fill keeps an existing value", async () => {
			const cache = cacheCreate(store(), { prefix: fresh(), schema: Foo });
			await cache.fill(foo.id, foo);
			await cache.fill(foo.id, { ...foo, name: "Second" });
			expect(await cache.get(foo.id)).toEqual(foo);
		});

		it("invalidate removes the value", async () => {
			const cache = cacheCreate(store(), { prefix: fresh(), schema: Foo });
			await cache.fill(foo.id, foo);
			await cache.invalidate(foo.id);
			expect(await cache.get(foo.id)).toBeUndefined();
		});

		it("a fill after an invalidate does not bring back the old value", async () => {
			const cache = cacheCreate(store(), { prefix: fresh(), schema: Foo });
			expect(await cache.get(foo.id)).toBeUndefined();
			// A read of v1 starts, a write changes the source and invalidates, then the read fills.
			await cache.invalidate(foo.id);
			await cache.fill(foo.id, foo);
			expect(await cache.get(foo.id)).toBeUndefined();
		});

		it("a fill lands again once the invalidate has expired", async () => {
			const cache = cacheCreate(store(), {
				prefix: fresh(),
				schema: Foo,
				tombstoneMs: 1_000,
			});
			await cache.invalidate(foo.id);
			await wait(1_100);
			await cache.fill(foo.id, foo);
			expect(await cache.get(foo.id)).toEqual(foo);
		});

		it("with keyOf, fill takes the value alone and get and invalidate take the id", async () => {
			const cache = cacheCreate(store(), {
				keyOf: (value: Foo) => value.id,
				prefix: `${prefix}-keyed`,
				schema: Foo,
			});
			await cache.fill(foo);
			expect(await cache.get(foo.id)).toEqual(foo);
			await cache.invalidate(foo.id);
			expect(await cache.get(foo.id)).toBeUndefined();
		});

		it("prefixes keep caches apart", async () => {
			const fooCache = cacheCreate(store(), {
				prefix: `${prefix}-a`,
				schema: Foo,
			});
			const barCache = cacheCreate(store(), {
				prefix: `${prefix}-b`,
				schema: Foo,
			});
			await fooCache.fill(foo.id, foo);
			expect(await barCache.get(foo.id)).toBeUndefined();
		});

		it("an entry that fails the schema is a miss", async () => {
			const oldCache = cacheCreate(store(), {
				prefix: `${prefix}-old`,
				schema: z.object({ id: z.string() }),
			});
			const newCache = cacheCreate(store(), {
				prefix: `${prefix}-old`,
				schema: Foo,
			});
			await oldCache.fill(foo.id, { id: foo.id });
			expect(await newCache.get(foo.id)).toBeUndefined();
		});

		it("takes any Standard Schema, also one that validates async", async () => {
			const cache = cacheCreate(store(), {
				prefix: `${prefix}-name`,
				schema: nameSchema,
			});
			await cache.fill("first", "First");
			expect(await cache.get("first")).toBe("First");

			await store().set({
				json: "2",
				key: `${prefix}-name:second`,
				ttlMs: 60_000,
			});
			expect(await cache.get("second")).toBeUndefined();
		});

		it("values round-trip through JSON, so a Date comes back a string", async () => {
			const cache = cacheCreate(store(), {
				prefix: `${prefix}-date`,
				schema: z.object({ at: z.date() }),
			});
			await cache.fill("at", { at: new Date() });
			expect(await cache.get("at")).toBeUndefined();
		});

		it("an entry expires after its TTL", async () => {
			// A TTL of a whole second, so a slow runner cannot expire the entry between the set and the first get.
			const cache = cacheCreate(store(), {
				prefix: fresh(),
				schema: Foo,
				ttlMs: 1_000,
			});
			await cache.fill(foo.id, foo);
			expect(await cache.get(foo.id)).toEqual(foo);
			await wait(1_100);
			expect(await cache.get(foo.id)).toBeUndefined();
		});
	});
};
