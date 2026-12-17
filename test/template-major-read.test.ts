import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { templateMajorRead } from "../scripts/template-major-read.ts";

const rootWith = (version: string): string => {
	const root = mkdtempSync(join(tmpdir(), "template-major-"));
	mkdirSync(join(root, "apps/app"), { recursive: true });
	writeFileSync(
		join(root, "apps/app/package.json"),
		JSON.stringify({ version }),
	);
	return root;
};

describe("templateMajorRead", () => {
	it("reads the major of a release and of a prerelease", () => {
		expect(templateMajorRead(rootWith("16.2.1"))).toBe(16);
		expect(templateMajorRead(rootWith("17.0.0-rc.1+build.5"))).toBe(17);
	});

	it("refuses a version that is not semver instead of answering NaN", () => {
		expect(() => templateMajorRead(rootWith("sixteen"))).toThrow(TypeError);
	});
});
