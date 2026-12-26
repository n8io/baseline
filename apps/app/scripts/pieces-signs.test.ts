import { mkdirSync, mkdtempDisposableSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { unignoredFiles } from "./pieces-signs.ts";
import { gitRun } from "./process-run.ts";

// Reads and runs no file of the app, only its import and a temporary repository.

describe("unignoredFiles", () => {
	it("lists tracked and new files, and leaves out gitignored ones", () => {
		using folder = mkdtempDisposableSync(join(tmpdir(), "unignored-files-"));
		mkdirSync(join(folder.path, ".agents/scratchpad"), { recursive: true });
		writeFileSync(join(folder.path, ".gitignore"), ".agents/scratchpad/\n");
		writeFileSync(join(folder.path, "tracked.ts"), "");
		gitRun(folder.path, ["init", "-q"]);
		gitRun(folder.path, ["add", "tracked.ts"]);
		writeFileSync(join(folder.path, "new.ts"), "");
		writeFileSync(join(folder.path, ".agents/scratchpad/notes.txt"), "");

		expect(unignoredFiles(folder.path).sort()).toEqual([
			".gitignore",
			"new.ts",
			"tracked.ts",
		]);
	});
});
