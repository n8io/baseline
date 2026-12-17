import { describe, expect, it } from "vitest";
import { prSizeUpgradeReleaseIsNewer } from "./pr-size-upgrade.ts";

const template = (release: string) => JSON.stringify({ release });

describe("prSizeUpgradeReleaseIsNewer", () => {
	it("is true when .template.json moves to a newer release", () => {
		expect(
			prSizeUpgradeReleaseIsNewer({
				after: template("29.0.1"),
				before: template("27.0.0"),
			}),
		).toBe(true);
	});

	it.each([
		["the same release", template("27.0.0"), template("27.0.0")],
		["an older release", template("27.0.0"), template("26.0.0")],
		["a missing file before", null, template("29.0.0")],
		["a missing file after", template("27.0.0"), null],
		["a file that is not JSON", "{", template("29.0.0")],
		["a release that is not a version", template("latest"), template("29.0.0")],
		["a file with no release", "{}", template("29.0.0")],
	])("is false for %s", (_name, before, after) => {
		expect(prSizeUpgradeReleaseIsNewer({ after, before })).toBe(false);
	});
});

// The pr-size scripts as text.
const sources = import.meta.glob(["./pr-size-*.ts", "!./pr-size-*.test.ts"], {
	eager: true,
	import: "default",
	query: "?raw",
}) as Record<string, string>;

describe("the pr-size scripts", () => {
	// The job runs them from a checkout with no `pnpm install`, so a package import dies with ERR_MODULE_NOT_FOUND.
	it("import only node: modules and each other", () => {
		expect(Object.keys(sources).length).toBeGreaterThan(3);
		const imports = Object.entries(sources)
			.flatMap(([name, text]) =>
				[...text.matchAll(/^import [^;]*? from "([^"]+)";/gm)].map(
					(match) => `${name}: ${match[1]}`,
				),
			)
			.filter((line) => !/: (node:|\.\/)/.test(line));
		expect(imports).toEqual([]);
	});
});
