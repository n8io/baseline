import { mkdirSync, mkdtempDisposableSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { gitRun } from "./process-run.ts";
import { templateUpgradeWeakened } from "./template-upgrade-weakened.ts";

// Reads and runs no file of the app, only its import and a temporary repository.

const expects = (count: number) =>
	`${Array.from({ length: count }, () => "expect(1).toBe(1);").join("\n")}\n`;

const write = (directory: string, path: string, text: string) => {
	mkdirSync(dirname(join(directory, path)), { recursive: true });
	writeFileSync(join(directory, path), text);
};

const repositoryCreate = (files: Record<string, string>) => {
	const folder = mkdtempDisposableSync(join(tmpdir(), "upgrade-weakened-"));
	gitRun(folder.path, ["init", "-q"]);
	for (const [path, text] of Object.entries(files)) {
		write(folder.path, path, text);
	}
	gitRun(folder.path, ["add", "-A"]);
	gitRun(folder.path, [
		"-c",
		"user.name=t",
		"-c",
		"user.email=t@t",
		"commit",
		"-qm",
		"Base",
	]);
	return folder;
};

describe("templateUpgradeWeakened", () => {
	it("lists a staged test file that lost expect( calls or was deleted, not one that gained or a source file", () => {
		using folder = repositoryCreate({
			"src/a.test.ts": expects(15),
			"src/b.test.ts": expects(2),
			"src/c.test.ts": expects(1),
			"src/d.ts": "export const d = 1;\n",
		});
		const directory = folder.path;
		write(directory, "src/a.test.ts", expects(14));
		write(directory, "src/b.test.ts", expects(3));
		gitRun(directory, ["rm", "-q", "src/c.test.ts"]);
		write(directory, "src/d.ts", "");
		gitRun(directory, ["add", "-A"]);

		expect(templateUpgradeWeakened(directory)).toEqual([
			{ from: 15, path: "src/a.test.ts", to: 14 },
			{ from: 1, path: "src/c.test.ts", to: undefined },
		]);
	});

	it("lists nothing when no test file changed", () => {
		using folder = repositoryCreate({ "src/a.test.ts": expects(2) });

		expect(templateUpgradeWeakened(folder.path)).toEqual([]);
	});
});
