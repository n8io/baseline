import { describe, expect, it } from "vitest";

// docs/agents/ui.md: `src/ui/routes.ts` is the only router config, so a page module in `routes/`
// that it does not list is a page nobody can reach. Every page module is listed.
const pageFiles = Object.keys(
	import.meta.glob("./routes/*.tsx", { query: "?raw" }),
).map((name) => name.replace("./routes/", ""));

const [config = ""] = Object.values(
	import.meta.glob("./routes.ts", {
		eager: true,
		import: "default",
		query: "?raw",
	}),
) as string[];

const pagesUnlisted = (files: readonly string[], text: string): string[] =>
	files.filter((name) => !text.includes(`"routes/${name}"`));

describe("route modules", () => {
	it("flags a page module that routes.ts does not list", () => {
		expect(
			pagesUnlisted(["a.tsx", "b.tsx"], 'route("a", "routes/a.tsx")'),
		).toEqual(["b.tsx"]);
	});

	it("lists every page module in routes.ts", () => {
		expect(pageFiles.length).toBeGreaterThan(0);
		expect(pagesUnlisted(pageFiles, config)).toEqual([]);
	});
});
