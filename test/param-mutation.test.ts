import { describe, expect, it } from "vitest";
import {
	type ArchitectureFile,
	architectureRules,
} from "../apps/app/architecture-test-rules.ts";
import { sourcesRead } from "./sources-read.ts";

// The Template runs A30 over all of apps/app (architecture.test.ts and structure.test.ts, so a
// Project runs it too); this runs it over the Packages and the root scripts.
const roots = ["packages", "scripts"];

const filesRead = (): ArchitectureFile[] =>
	sourcesRead(roots).map(({ path, source }) => ({ imports: [], path, source }));

describe("inputs", () => {
	it("changes no input in a Package or a root script (A30)", () => {
		const files = filesRead();
		expect(files.length).toBeGreaterThan(100);
		expect(architectureRules["A30"]?.(files)).toEqual([]);
	});
});
