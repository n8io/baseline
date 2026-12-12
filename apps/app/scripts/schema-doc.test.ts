import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The files this test reads or runs from disk, so `pnpm test --changed` runs it when one changes.
import.meta.glob(
	[
		"./schema-doc.ts",
		"./schema-doc-create.ts",
		"../docs/schema.md",
		"../src/contexts/*/adapters/outbound/*-table.ts",
	],
	{ query: "?raw" },
);

describe("docs/schema.md", () => {
	it("matches the Drizzle tables (run pnpm schema-doc when it does not)", () => {
		expect(() =>
			execFileSync("node", ["scripts/schema-doc.ts", "--check"], {
				stdio: "pipe",
			}),
		).not.toThrow();
	});

	it("lists a table, a column and an index", () => {
		const text = readFileSync("docs/schema.md", "utf8");
		expect(text).toContain("## `foo.foo`");
		expect(text).toContain("`created_at`");
		expect(text).toContain("`foo_name_key` (unique)");
	});
});
