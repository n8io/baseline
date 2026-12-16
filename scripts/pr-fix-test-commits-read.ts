// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// The commits a pull request adds to its base, oldest first, merges left out and only the branch's own line
// followed, each with the files it changed. A rename lists both paths.
import { execFileSync } from "node:child_process";
import type { PrFixTestCommit } from "./pr-fix-test-check.ts";

export const prFixTestCommitsRead = ({
	base,
	cwd,
	head,
}: {
	base: string;
	cwd?: string | null;
	head: string;
}): PrFixTestCommit[] =>
	execFileSync(
		"git",
		[
			"-c",
			"core.quotepath=off",
			"log",
			"--reverse",
			"--no-merges",
			"--first-parent",
			"--no-renames",
			"--name-only",
			"--format=%x00%H",
			`${base}..${head}`,
		],
		{ cwd: cwd ?? undefined, encoding: "utf8", maxBuffer: 1 << 28 },
	)
		.split("\0")
		.filter((chunk) => chunk.trim() !== "")
		.map((chunk) => {
			const [sha = "", ...files] = chunk.split("\n").filter(Boolean);
			return { files, sha };
		});
