import { existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { workflowRead } from "./workflow-read.ts";

// mutation-nightly.yml's mutation job lists its Packages by hand. A Package with a stryker.config.mjs that the list
// leaves out would never have its floor checked, so this compares the list with the folders.

const root = resolve(import.meta.dirname, "..");
const ci = workflowRead("mutation-nightly.yml");

// The `package: [a, b]` list of the mutation job's matrix, wrapped over lines included.
const matrixRead = (): string[] => {
	const body = ci.slice(ci.indexOf("\n  mutation:\n"));
	const list = /^ {8}package:\s*\[([^\]]*)\]/m.exec(body)?.[1] ?? "";

	return list
		.split(",")
		.map((name) => name.trim())
		.filter((name) => name !== "")
		.sort();
};

describe("mutation-nightly.yml's mutation matrix", () => {
	it("lists exactly the Packages that have a stryker.config.mjs", () => {
		const packages = readdirSync(join(root, "packages"), {
			withFileTypes: true,
		})
			.filter(
				(entry) =>
					entry.isDirectory() &&
					existsSync(join(root, "packages", entry.name, "stryker.config.mjs")),
			)
			.map((entry) => entry.name)
			.sort();

		expect(packages.length).toBeGreaterThan(0);
		expect(matrixRead()).toEqual(packages);
	});
});
