import { describe, expect, it } from "vitest";

// Each snippet on the landing page runs here, so what the page shows is what the Packages do. The
// modules load while the file is collected, where no test timeout applies, so a busy machine
// slows the load and not a test.
const result = await import("./result.ts");
const id = await import("./id.ts");
const queue = await import("./queue.ts");

describe("landing examples", () => {
	it("result: an under-age check is an err with its type", () => {
		expect(result.kind).toBe("TooYoung");
		expect(result.ageCheck(30)).toEqual({ ok: true, value: 30 });
	});

	it("id: an id matches its prefix and round-trips through a uuid", () => {
		expect(id.fooId.startsWith("foo_")).toBe(true);
		expect(id.matches).toBe(true);
		expect(id.roundTrip).toBe(true);
	});

	it("queue: the memory publisher records the publish", () => {
		expect(queue.published).toEqual([
			{ data: { name: "a" }, key: "foo_1", name: "foo.created" },
		]);
	});
});
