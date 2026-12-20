import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { repoRoot } from "./repo-root.ts";

// The guard scripts that baseline runs from its own scripts/ are copies of the Template's copies in
// apps/app/scripts/, which Projects receive. Each pair below must match apart from its leading header
// comment, so a change to one side lands on the other. Four pairs differ on purpose (paths, Template
// imports, a different turbo run) and are not listed.
const copies = [
	"agent-hook-format.ts",
	"agent-hook-git-out.ts",
	"agent-hook-input-parse.ts",
	"agent-hook-input-read.ts",
	"agent-hook-origin-head-set.ts",
	"agent-hook-command-is-push.ts",
	"agent-hook-push.ts",
	"agent-hook-review-record.ts",
	"agent-hook-review-state.ts",
	"agent-hook-stop-is-changed.ts",
	"pr-size-count.ts",
	"pr-size-file-is-generated.ts",
	"pr-size-generated.ts",
	"pr-size-limit.ts",
	"tests-weakened-check.ts",
	"tests-weakened-config-is-changed.ts",
	"tests-weakened-config-pattern.ts",
	"tests-weakened-expects-count.ts",
	"tests-weakened-file-pattern.ts",
	"tests-weakened-removed-section.ts",
] as const;

// The code under the header comment, leading blank lines dropped.
const codeAfterHeader = (file: string): string => {
	const lines = readFileSync(join(repoRoot, file), "utf8").split("\n");
	const first = lines.findIndex(
		(line) => !line.startsWith("//") && line.trim() !== "",
	);
	return lines.slice(first).join("\n");
};

describe("guard script copies stay in step", () => {
	it.each(copies)(
		"%s matches its Template copy apart from the header",
		(name) => {
			expect(codeAfterHeader(`scripts/${name}`)).toBe(
				codeAfterHeader(`apps/app/scripts/${name}`),
			);
		},
	);
});
