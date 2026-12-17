import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { nodeMajorRead } from "../scripts/node-major-read.ts";

const rootWith = (text: string): string => {
	const root = mkdtempSync(join(tmpdir(), "node-major-"));
	writeFileSync(join(root, ".node-version"), text);
	return root;
};

describe("nodeMajorRead", () => {
	it.each([
		["26\n", "26"],
		["v26.1\n", "26"],
		["26.1.0", "26"],
		["v26.1.0-rc.1\n", "26"],
	])("reads the major of %j", (text, major) => {
		expect(nodeMajorRead(rootWith(text))).toBe(major);
	});

	it.each(["lts/*\n", "\n", "x26\n"])("refuses %j", (text) => {
		expect(() => nodeMajorRead(rootWith(text))).toThrow(
			".node-version must start with a Node major, such as 26",
		);
	});
});
