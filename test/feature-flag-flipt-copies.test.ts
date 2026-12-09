import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// docs/agents/packages.md "Shared helpers": feature-flags-browser copies two files of
// feature-flags-server's Flipt adapter, so the browser never depends on the server's Package. Each
// pair must stay in step. The test compares them after normalising what must differ: the
// `Server` and `Browser` in each name, and the `//` comments (the first names the other copy).
const pairs = [
	["context", "feature-flags-server-flipt-context.ts"],
	["read", "feature-flags-server-flipt-read.ts"],
] as const;

const normalised = (path: string): string =>
	readFileSync(new URL(`../${path}`, import.meta.url), "utf8")
		.replace(/\b(featureFlags|FeatureFlags)(Server|Browser)Flipt/g, "$1XFlipt")
		.replace(/^\s*\/\/.*$/gm, "")
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line !== "")
		.join("\n");

describe("Flipt adapter copies", () => {
	it.each(pairs)("keep the %s file the same in both Packages", (name, file) => {
		const server = normalised(`packages/feature-flags-server/src/${file}`);
		const browser = normalised(
			`packages/feature-flags-browser/src/${file.replace("server", "browser")}`,
		);

		// Non-vacuous: the normalisation must have left the code in place to compare.
		expect(server).toContain("featureFlagsXFlipt");
		expect(
			browser,
			`the ${name} files of feature-flags-server and feature-flags-browser have drifted: make the same change in both`,
		).toBe(server);
	});
});
