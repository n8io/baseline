import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { siteContentCreate } from "./site-content.ts";

const root = path.resolve(import.meta.dirname, "../..");
const repo = {
	list: (folder: string) => readdirSync(path.join(root, folder)),
	pathKind: (repoPath: string) =>
		existsSync(path.join(root, repoPath))
			? statSync(path.join(root, repoPath)).isDirectory()
				? ("directory" as const)
				: ("file" as const)
			: ("missing" as const),
	read: (repoPath: string) => readFileSync(path.join(root, repoPath), "utf8"),
};

describe("siteContentCreate", () => {
	const content = siteContentCreate({
		base: "/baseline/latest/",
		ref: "main",
		repo,
	});
	const page = (name: string) =>
		content.pages.find((found) => found.path === name)?.content ?? "";

	it("makes a page for each source", () => {
		const paths = content.pages.map((found) => found.path);

		expect(paths).toContain("index.mdx");
		expect(paths).toContain("getting-started.md");
		expect(paths).toContain("decisions/index.md");
		expect(paths).toContain("packages/result.md");
		expect(paths.filter((name) => name.startsWith("packages/"))).toHaveLength(
			content.landing.packages.length,
		);
	});

	it("orders Packages as the README's table does and drops the README heading", () => {
		expect(page("packages/analytics.md")).toContain('"order":0');
		expect(page("packages/result.md")).toContain(
			'title: "@n8io/baseline-result"',
		);
		expect(page("packages/result.md")).not.toContain("\n# @n8io");
	});

	it("copies the hero diagram and every diagram a page shows", () => {
		expect(content.assets).toContain("root-hero.svg");
		expect(content.assets).toContain("id-anatomy.svg");
	});

	it("throws when a Package has no row in the README", () => {
		const fewer = {
			...repo,
			read: (p: string) =>
				p === "README.md"
					? repo.read(p).replace(/^\| .*\(packages\/shared\).*\n/m, "")
					: repo.read(p),
		};

		expect(() =>
			siteContentCreate({ base: "/", ref: "main", repo: fewer }),
		).toThrow(/no row: shared/);
	});
});
