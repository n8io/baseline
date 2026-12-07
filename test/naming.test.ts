import { describe, expect, it } from "vitest";
import {
	type ArchitectureFile,
	architectureRules,
} from "../apps/app/architecture-test-rules.ts";
import { sourcesRead } from "./sources-read.ts";

// The Template runs A23 over all of apps/app (architecture.test.ts and structure.test.ts, so a
// Project runs it too); this runs it over the rest of the repository.
const roots = ["packages", "scripts", "test"];

// A23 exempts a Template's scripts/ (commands named after their pnpm script), so the maintainer
// scripts are checked under a name it does not recognise: their files follow the same rule.
const filesRead = (): ArchitectureFile[] =>
	sourcesRead(roots).map(({ path, source }) => ({
		imports: [],
		path: path.replace(/^scripts\//, "maintainer/scripts/"),
		source,
	}));

describe("naming", () => {
	it("names every export outside apps/app generic to specific (A23)", () => {
		const files = filesRead();
		expect(files.length).toBeGreaterThan(100);
		expect(architectureRules["A23"]?.(files)).toEqual([]);
	});
});
