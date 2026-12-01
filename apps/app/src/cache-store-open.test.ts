import { describe, expect, it } from "vitest";
import { cacheStoreOpen } from "./cache-store-open.ts";

// The Redis branch is cacheStoreRedisCreate itself; the cache Package tests it on a real Redis.
describe("cacheStoreOpen", () => {
	it("keeps entries in memory for memory://", async () => {
		const { cacheStore } = cacheStoreOpen({ redis: "memory" });
		await cacheStore.set({ json: "{}", key: "entry:1", ttlMs: 1_000 });
		expect(await cacheStore.get("entry:1")).toBe("{}");
	});

	it("closes only after a write it started is done", async () => {
		const { cacheStore, step } = cacheStoreOpen({ redis: "memory" });
		const write = cacheStore.setIfAbsent({
			json: "{}",
			key: "entry:2",
			ttlMs: 1_000,
		});
		let closed = false;
		const closing = step.close().then(() => {
			closed = true;
		});

		await closing;
		await write;

		expect(closed).toBe(true);
		expect(await cacheStore.get("entry:2")).toBe("{}");
	});
});
