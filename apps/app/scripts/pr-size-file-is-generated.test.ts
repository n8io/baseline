import { describe, expect, it } from "vitest";
import { prSizeFileIsGenerated } from "./pr-size-file-is-generated.ts";

describe("prSizeFileIsGenerated", () => {
	it("takes a new Model's files, a migration and its snapshot", () => {
		expect(
			prSizeFileIsGenerated({
				created: true,
				path: "src/contexts/billing/adapters/outbound/kid-table.ts",
			}),
		).toBe(true);
		expect(
			prSizeFileIsGenerated({
				created: true,
				path: "migrations/20261220101010_billing_create/snapshot.json",
			}),
		).toBe(true);
	});

	it("leaves a hand-written file and a later edit to count", () => {
		expect(
			prSizeFileIsGenerated({
				created: true,
				path: "src/contexts/billing/application/kid-refund.ts",
			}),
		).toBe(false);
		expect(
			prSizeFileIsGenerated({
				created: false,
				path: "src/contexts/billing/adapters/outbound/kid-table.ts",
			}),
		).toBe(false);
	});
});
