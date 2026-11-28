import { describe, expect, it } from "vitest";
import { entryImportsReach } from "../../../test/entry-imports-reach.ts";

// The main entry must load in a service that installs neither react nor react-router, and the
// testing entry loads no package at all. Test runners and test helpers in what a Package ships are
// checked for every Package by test/package-testing.test.ts.
const srcDir = new URL("./", import.meta.url);
const reachableImports = (entry: string) => entryImportsReach(srcDir, entry);

describe("the main entry", () => {
	it("reaches no file that imports react or react-router", () => {
		const imports = reachableImports("./index.ts");
		const reactImports = [...imports].flatMap(([file, specifiers]) =>
			specifiers
				.filter((specifier) => /^react(?:-router)?(?:\/|$)/.test(specifier))
				.map((specifier) => `${file} imports ${specifier}`),
		);

		expect(imports.size).toBeGreaterThan(3);
		expect(reactImports).toStrictEqual([]);
	});
});

describe("the testing entry", () => {
	it("imports no package, so no server and no test runner", () => {
		const imports = reachableImports("./testing.ts");
		const packageImports = [...imports].flatMap(([file, specifiers]) =>
			specifiers
				.filter((specifier) => !specifier.startsWith("./"))
				.map((specifier) => `${file} imports ${specifier}`),
		);

		expect(imports.size).toBe(2);
		expect(packageImports).toStrictEqual([]);
	});
});
