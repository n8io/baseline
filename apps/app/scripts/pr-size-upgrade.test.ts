import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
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

describe("the pr-size scripts", () => {
	// The job runs them from a checkout with no `pnpm install`, so a package import dies with ERR_MODULE_NOT_FOUND.
	it("import only node: modules and each other", () => {
		const imports = readdirSync(import.meta.dirname)
			.filter(
				(name) => /^pr-size-.*\.ts$/.test(name) && !name.endsWith(".test.ts"),
			)
			.flatMap((name) =>
				[
					...readFileSync(join(import.meta.dirname, name), "utf8").matchAll(
						/^import [^;]*? from "([^"]+)";/gm,
					),
				].map((match) => `${name}: ${match[1]}`),
			)
			.filter((line) => !/: (node:|\.\/)/.test(line));
		expect(imports).toEqual([]);
	});
});
