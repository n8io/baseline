import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { pieces } from "../apps/app/scripts/pieces-names.ts";
import { repoRoot } from "./repo-root.ts";

const e2eDirectory = "apps/app/test/e2e";
// A browser test that creates an entry through a page has nothing to drive once ui is removed.
const pageCreates = /uiEntryCreate\(/;

describe("browser tests of the ui Piece", () => {
	it("are all deleted with ui, so a Project without pages has none left to fail", () => {
		const needPages = readdirSync(join(repoRoot, e2eDirectory))
			.filter((name) => name.endsWith(".test.ts"))
			.filter((name) =>
				pageCreates.test(
					readFileSync(join(repoRoot, e2eDirectory, name), "utf8"),
				),
			)
			.map((name) => `test/e2e/${name}`);

		expect(needPages).not.toEqual([]);
		for (const path of needPages) {
			expect(pieces.ui.paths, path).toContain(path);
		}
	});

	it("leave the first page's form to ui-entry.ts, so a Project that replaces the page changes one file", () => {
		const formUsers = readdirSync(join(repoRoot, e2eDirectory))
			.map((name) => join(e2eDirectory, name))
			.concat("apps/app/scripts/ui-shot.ts")
			.filter((path) =>
				/getByLabel\("Name"\)|name: "(?:Create|Save)"/.test(
					readFileSync(join(repoRoot, path), "utf8"),
				),
			);

		expect(formUsers).toEqual([]);
	});
});
