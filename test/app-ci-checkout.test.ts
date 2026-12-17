import { describe, expect, it } from "vitest";
import { workflowRead } from "./workflow-read.ts";

describe("app-ci.yml checkouts", () => {
	// Credentials are off, so a blobless clone dies on "could not read Username" the first time a job needs a
	// blob the checkout lacks (a base worktree or a diff on a large pull request).
	it("fetch every blob: no `filter: blob:none`", () => {
		const lines = workflowRead("app-ci.yml")
			.split("\n")
			.filter((line) => line.trim().startsWith("filter:"));
		expect(lines).toEqual([]);
	});
});
