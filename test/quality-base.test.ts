import { describe, expect, it } from "vitest";
import { qualityBaseCompare } from "../scripts/quality-base-compare.ts";

const zero = { casts: 0, complexity: 0, duplicatedLines: 0, warnings: 0 };
const side = {
	ratchet: { "packages/a": { ...zero, casts: 4 } },
	strykerBreaks: { "stryker.shared.mjs": 90 },
	suppressions: { biomeIgnore: 5 },
};

describe("quality floors against the base branch", () => {
	it("passes an unchanged or tightened floor", () => {
		expect(qualityBaseCompare({ base: side, head: side })).toEqual([]);
		expect(
			qualityBaseCompare({
				base: side,
				head: {
					ratchet: { "packages/a": { ...zero, casts: 3 } },
					strykerBreaks: { "stryker.shared.mjs": 95 },
					suppressions: { biomeIgnore: 4 },
				},
			}),
		).toEqual([]);
	});

	it("fails a raised count, a lowered break and a new suppression", () => {
		expect(
			qualityBaseCompare({
				base: side,
				head: {
					ratchet: { "packages/a": { ...zero, casts: 9 } },
					strykerBreaks: { "stryker.shared.mjs": 80 },
					suppressions: { biomeIgnore: 6 },
				},
			}),
		).toEqual([
			"quality-ratchet.json packages/a casts was raised from 4 to 9; fix the code instead",
			"stryker.shared.mjs: Stryker break went from 90 to 80; add tests instead",
			"biomeIgnore comments went from 5 to 6; fix the code instead of suppressing it",
		]);
	});

	it("fails a deleted Stryker config", () => {
		expect(
			qualityBaseCompare({
				base: side,
				head: { ...side, strykerBreaks: {} },
			}),
		).toEqual([
			"stryker.shared.mjs: Stryker break went from 90 to none; add tests instead",
		]);
	});
});
