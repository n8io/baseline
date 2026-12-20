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

	it("fails a budget when a request has no transfer size", () => {
		const count = lighthouseBudgetMeasureRequestCount([{}]);

		expect(count).toBeNaN();
	});
});
