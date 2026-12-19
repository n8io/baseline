import { describe, expect, it } from "vitest";
import { docsAnchorOf } from "../scripts/docs-anchor-of.ts";
import { docsLinksCheck } from "../scripts/docs-links-check.ts";
import { docsLinksRead } from "../scripts/docs-links-read.ts";
import { docsUrlsRead } from "../scripts/docs-urls-read.ts";

// A doc that points at a file, heading or path that moved sends an agent to nothing. The same check runs on every
// pull request; the live-URL half (scripts/docs-urls-check.ts) needs the network and runs nightly.
describe("doc links", () => {
	it("resolves every relative link, anchor and backticked repo path", () => {
		expect(docsLinksCheck()).toEqual([]);
	});

	it("reads links and paths outside code fences only", () => {
		const markdown = [
			"See [the guide](docs/a.md#top) and `docs/b.md`.",
			"```",
			"[hidden](docs/c.md) `docs/d.md`",
			"```",
			"![image](docs/e.png)",
		].join("\n");

		expect(docsLinksRead(markdown)).toEqual([
			{ kind: "link", line: 1, target: "docs/a.md#top" },
			{ kind: "path", line: 1, target: "docs/b.md" },
		]);
	});

	it("turns a heading into GitHub's anchor", () => {
		expect(docsAnchorOf("Where does `X` go? (Part 2)")).toBe(
			"where-does-x-go-part-2",
		);
	});

	it("reads external URLs, skipping templates, endpoints and sign-in pages", () => {
		const markdown = [
			"Docs: https://vite.dev/llms.txt, and https://github.com/n8io/baseline/settings/actions.",
			"Endpoint https://clientsdk.launchdarkly.com/ and https://registry.npmjs.org/@n8io/baseline-<name>.",
			"```",
			"https://hidden.dev/",
			"```",
		].join("\n");

		expect(docsUrlsRead(markdown)).toEqual(["https://vite.dev/llms.txt"]);
	});
});
