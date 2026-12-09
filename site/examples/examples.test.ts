import { describe, expect, it } from "vitest";

// Each snippet on the landing page runs here, so what the page shows is what the Packages do.
describe("landing examples", () => {
	it("result: an under-age check is an err with its type", async () => {
		const { ageCheck, kind } = await import("./result.ts");

		expect(kind).toBe("TooYoung");
		expect(ageCheck(30)).toEqual({ ok: true, value: 30 });
	});

	it("id: an id matches its prefix and round-trips through a uuid", async () => {
		const { fooId, matches, roundTrip } = await import("./id.ts");

		expect(fooId.startsWith("foo_")).toBe(true);
		expect(matches).toBe(true);
		expect(roundTrip).toBe(true);
	});

	it("queue: the memory publisher records the publish", async () => {
		const { published } = await import("./queue.ts");

		expect(published).toEqual([
			{ data: { name: "a" }, key: "foo_1", name: "foo.created" },
		]);
	});
});
