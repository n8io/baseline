import { describe, expect, it } from "vitest";
import { pieces } from "./pieces-names.ts";

// Reads and runs no file of the app, only the browser tests' text through the glob below.
const e2eTests = import.meta.glob<string>("../test/e2e/*.test.ts", {
	eager: true,
	import: "default",
	query: "?raw",
});

// A browser test that creates an entry through a page has nothing to drive once ui is removed.
const pageCreates = /getByRole\("button", \{ name: "Create" \}\)/;

describe("browser tests of the ui Piece", () => {
	it("are all deleted with ui, so a Project without pages has none left to fail", () => {
		const needPages = Object.entries(e2eTests)
			.filter(([, text]) => pageCreates.test(text))
			.map(([path]) => path.replace("../", ""));

		expect(needPages).not.toEqual([]);
		for (const path of needPages) {
			expect(pieces.ui.paths, path).toContain(path);
		}
	});
});
