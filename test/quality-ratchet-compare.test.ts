import { describe, expect, it } from "vitest";
import { qualityRatchetCompare } from "../scripts/quality-ratchet-compare.ts";

const counts = (casts: number) => ({
	casts,
	complexity: 0,
	duplicatedLines: 0,
	warnings: 0,
});

describe("qualityRatchetCompare", () => {
	it("tells an agent to lower a count that rose, never to raise the floor", () => {
		const { raised } = qualityRatchetCompare({
			current: { "packages/id": counts(2) },
			floor: { "packages/id": counts(1) },
		});
		expect(raised).toHaveLength(1);
		expect(raised[0]).toContain("packages/id casts rose from 1 to 2");
		expect(raised[0]).toContain("lower the count instead");
	});

	it("reports a count that fell so `pnpm quality:write` can lower the floor", () => {
		expect(
			qualityRatchetCompare({
				current: { "packages/id": counts(0) },
				floor: { "packages/id": counts(3) },
			}).lowered,
		).toEqual(["packages/id casts: 3 -> 0"]);
	});

	it("treats a scope missing from the floor as zero", () => {
		expect(
			qualityRatchetCompare({
				current: { "packages/new": counts(1) },
				floor: {},
			}).raised,
		).toHaveLength(1);
	});
});
