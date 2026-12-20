import { describe, expect, it } from "vitest";
import { lighthouseBudgetMeasureRequestCount } from "./lighthouse-budget-measure.ts";

describe("lighthouseBudgetMeasureRequestCount", () => {
	it("counts no request the browser answered from its cache", () => {
		const count = lighthouseBudgetMeasureRequestCount([
			{ transferSize: 2321 },
			{ transferSize: 0 },
		]);

		expect(count).toBe(1);
	});
});
