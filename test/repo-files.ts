import { execFileSync } from "node:child_process";
import { repoRoot } from "./repo-root.ts";

// Every tracked or new file under a folder of the repository, by its path from the repository root with `/`
// separators. Asks git rather than walking the folder, so `node_modules` and build output (thousands
// of files) are never read.
export const repoFilesIn = (folder: string): string[] =>
	execFileSync(
		"git",
		[
			"ls-files",
			"-z",
			"--cached",
			"--others",
			"--exclude-standard",
			"--",
			folder,
		],
		{
			cwd: repoRoot,
			encoding: "utf8",
			maxBuffer: 64 * 1024 * 1024,
		},
	)
		.split("\0")
		.filter((name) => name !== "");
