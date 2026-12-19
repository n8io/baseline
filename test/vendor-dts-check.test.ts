import { describe, expect, it } from "vitest";
import { vendorDtsAllowed } from "../scripts/vendor-dts-allowed.ts";
import { vendorDtsProblems } from "../scripts/vendor-dts-problems.ts";
import { vendorDtsRead } from "../scripts/vendor-dts-read.ts";

// The source scan misses a vendor type that the build infers into a Package's .d.ts. The scan itself needs a built
// tree, so it runs after `pnpm build` (nightly and in the Packages job); this covers how it reads one.
describe("built Package vendor scan", () => {
	const files = [
		{
			name: "index.d.ts",
			source: 'import { A } from "pg-boss";\nexport type B = A;',
		},
		{
			name: "flipt.d.ts",
			source: 'import { C } from "@flipt-io/flipt-client-js/node";',
		},
		{
			name: "util.d.ts",
			source: 'type D = import("zod").ZodType;\nimport { E } from "./e.ts";',
		},
	];

	it("reads vendor modules outside a vendor's own entry", () => {
		expect(vendorDtsRead(files, "queue")).toEqual([
			"queue:pg-boss",
			"queue:zod",
		]);
	});

	it("fails on a new vendor name and on a stale allowance", () => {
		const allowed = Object.keys(vendorDtsAllowed);
		expect(vendorDtsProblems([...allowed, "cache:redis"])).toEqual([
			"cache:redis is named in a built type outside a vendor entry",
		]);
		expect(vendorDtsProblems(allowed.slice(1))).toEqual([
			`${allowed[0]} is allowed but no longer named; remove it`,
		]);
	});
});
