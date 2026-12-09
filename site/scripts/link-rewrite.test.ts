import { describe, expect, it } from "vitest";
import { linkRewrite } from "./link-rewrite.ts";

const known = new Set(["CONTEXT.md", "docs/agents/readmes.md", "apps/app"]);
const options = {
	base: "/baseline/v28/",
	pathKind: (repoPath: string) =>
		repoPath === "apps/app"
			? ("directory" as const)
			: known.has(repoPath)
				? ("file" as const)
				: ("missing" as const),
	ref: "app@28.0.0",
	source: "packages/id/README.md",
};
const rewrite = (markdown: string) => linkRewrite({ ...options, markdown });

describe("linkRewrite", () => {
	it("points another Package, a document and an ADR at their site pages", () => {
		expect(
			rewrite(
				"[a](../cache) [b](../cache/README.md#x) [c](../../docs/getting-started.md) [d](../../docs/adr/0005-vendor-escape-hatch.md)",
			).markdown,
		).toBe(
			"[a](/baseline/v28/packages/cache/) [b](/baseline/v28/packages/cache/#x) [c](/baseline/v28/getting-started/) [d](/baseline/v28/decisions/0005-vendor-escape-hatch/)",
		);
	});

	it("pins a repository file to the release ref, a directory as a tree", () => {
		expect(
			rewrite("[a](../../CONTEXT.md#t) [b](../../apps/app)").markdown,
		).toBe(
			"[a](https://github.com/n8io/baseline/blob/app@28.0.0/CONTEXT.md#t) [b](https://github.com/n8io/baseline/tree/app@28.0.0/apps/app)",
		);
	});

	it("serves a diagram from the build, whichever way the README names it", () => {
		const out = rewrite(
			'<img src="https://raw.githubusercontent.com/n8io/baseline/main/docs/readme/id-anatomy.svg"> ![x](../../docs/readme/root-hero.svg)',
		);

		expect(out.markdown).toBe(
			'<img src="/baseline/v28/readme/id-anatomy.svg"> ![x](/baseline/v28/readme/root-hero.svg)',
		);
		expect(out.assets).toEqual(["id-anatomy.svg", "root-hero.svg"]);
	});

	it("leaves anchors, other hosts and code fences alone", () => {
		const text = "[a](#x) [b](https://example.com/a)\n```\n[c](../cache)\n```";

		expect(rewrite(text).markdown).toBe(text);
	});

	it("throws on a link to a file that is not in the repository", () => {
		expect(() => rewrite("[a](../../nope.md)")).toThrow(
			/nope\.md, which is not in the repository/,
		);
	});
});
