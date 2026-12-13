import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { qualityMeasure } from "../scripts/quality-measure.ts";
import { qualityRatchetCompare } from "../scripts/quality-ratchet-compare.ts";

// Type casts, Biome warnings, over-complex functions and duplicated lines only go down. The floor is
// quality-ratchet.json; a count above it fails with what to fix. A count below it does not fail: every pull request
// that lowered one would edit the same file and conflict with the next, so they would all merge main in and rerun CI.
// A cleanup lowers the floor with `pnpm quality:write`; a floor left high only leaves headroom until then.
const root = fileURLToPath(new URL("..", import.meta.url));
const floor = JSON.parse(
	readFileSync(new URL("../quality-ratchet.json", import.meta.url), "utf8"),
);
// One lint pass and one duplication scan per scope, about 6 s on 4 CPUs; the budget is the measure's, not a wait.
const measureBudgetMs = 60_000;

describe("quality-ratchet.json", () => {
	it("is not exceeded by any scope", { timeout: measureBudgetMs }, async () => {
		const { counts } = await qualityMeasure(root);
		const { raised } = qualityRatchetCompare({
			current: counts,
			floor,
		});
		expect(raised).toEqual([]);
	});
});
