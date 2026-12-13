import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// docs/agents/ui.md: `src/ui/routes.ts` is the only router config, so a page module in `routes/`
// that it does not list is a page nobody can reach. Every page module is listed.
const routes = readFileSync(new URL("routes.ts", import.meta.url), "utf8");

const pagesUnlisted = (files: readonly string[], config: string): string[] =>
	files
		.filter((name) => /\.tsx$/.test(name))
		.filter((name) => !config.includes(`"routes/${name}"`));

describe("route modules", () => {
	it("flags a page module that routes.ts does not list", () => {
		expect(
			pagesUnlisted(
				["a.tsx", "b.tsx", "a.test.ts"],
				'route("a", "routes/a.tsx")',
			),
		).toEqual(["b.tsx"]);
	});

	it("lists every page module in routes.ts", () => {
		expect(
			pagesUnlisted(readdirSync(new URL("routes/", import.meta.url)), routes),
		).toEqual([]);
	});
});
