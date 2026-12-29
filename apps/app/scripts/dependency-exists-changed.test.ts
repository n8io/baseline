import { mkdirSync, mkdtempDisposableSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { dependencyExistsChanged } from "./dependency-exists-changed.ts";
import { gitRun } from "./process-run.ts";

// Reads and runs no file of the app, only its import and a temporary repository.

const commit = (directory: string, path: string, text: string) => {
	mkdirSync(dirname(join(directory, path)), { recursive: true });
	writeFileSync(join(directory, path), text);
	gitRun(directory, ["add", "-A"]);
	gitRun(directory, ["commit", "-qm", "Change"]);
};

describe("dependencyExistsChanged", () => {
	it("lists what a manifest in a non-ASCII folder gains", () => {
		using folder = mkdtempDisposableSync(join(tmpdir(), "dependency-changed-"));
		gitRun(folder.path, ["init", "-q"]);
		gitRun(folder.path, ["config", "core.quotePath", "true"]);
		gitRun(folder.path, ["config", "user.name", "t"]);
		gitRun(folder.path, ["config", "user.email", "t@t"]);
		commit(folder.path, "apps/é/package.json", "{}");
		gitRun(folder.path, ["tag", "base"]);
		commit(
			folder.path,
			"apps/é/package.json",
			'{ "dependencies": { "zod": "4.0.0" } }',
		);

		expect(dependencyExistsChanged("base", folder.path)).toEqual([
			{ name: "zod", path: "apps/é/package.json", spec: "4.0.0" },
		]);
	});
});
