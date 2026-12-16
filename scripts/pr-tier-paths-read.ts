// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// The paths a branch changes against a base. A rename lists both paths, so moving a file out of a High path counts.
import { execFileSync } from "node:child_process";

export const prTierPathsRead = (base: string): string[] =>
	execFileSync(
		"git",
		[
			"-c",
			"core.quotepath=off",
			"diff",
			"--name-only",
			"--no-renames",
			`${base}...HEAD`,
		],
		{ encoding: "utf8", maxBuffer: 1 << 28 },
	)
		.split("\n")
		.filter(Boolean);
