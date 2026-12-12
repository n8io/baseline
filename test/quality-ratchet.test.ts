import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { qualityMeasure } from "../scripts/quality-measure.ts";
import { qualityRatchetCompare } from "../scripts/quality-ratchet-compare.ts";

// Type casts, Biome warnings, over-complex functions and duplicated lines only go down. The floor is
// quality-ratchet.json; a count above it fails with what to fix, a count below it asks to lower the file.
const root = fileURLToPath(new URL("..", import.meta.url));
const floor = JSON.parse(
	readFileSync(new URL("../quality-ratchet.json", import.meta.url), "utf8"),
);
// One lint pass and one duplication scan per scope, about 6 s on 4 CPUs; the budget is the measure's, not a wait.
const measureBudgetMs = 60_000;

describe("quality-ratchet.json", () => {
	it("is not exceeded by any scope", { timeout: measureBudgetMs }, async () => {
		const { counts } = await qualityMeasure(root);
		const { lowered, raised } = qualityRatchetCompare({
			current: counts,
			floor,
		});
		expect(raised).toEqual([]);
		expect(
			lowered,
			"A count fell: run `pnpm quality:write` and commit quality-ratchet.json so the floor follows it down",
		).toEqual([]);
	});
});
