import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { schemaDocCreate } from "./schema-doc-create.ts";
import { templateFileRender } from "./template-render-files.ts";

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

	it("renders as the empty schema document without foo's tables", () => {
		const text = readFileSync("docs/schema.md", "utf8");
		const answers = { description: "", name: "p", release: "" };
		expect(
			templateFileRender({ path: "docs/schema.md", text }, answers)?.text,
		).toBe(schemaDocCreate([]));
	});

	it("starts with its title", () => {
		expect(readFileSync("docs/schema.md", "utf8")).toMatch(
			/^# Database schema\n/,
		);
	});
});
