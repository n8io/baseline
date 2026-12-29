// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// The files a branch changes against a base, with their added and deleted lines. Renames count only
// the lines that changed in the file, as GitHub's diff does.
import { execFileSync } from "node:child_process";
import type { PrSizeFile } from "../apps/app/scripts/pr-size-count.ts";

export const prSizeFilesRead = (base: string): PrSizeFile[] =>
	execFileSync(
		"git",
		["diff", "--numstat", "--find-renames", `${base}...HEAD`],
		{
			encoding: "utf8",
			maxBuffer: 1 << 28,
		},
	)
		.split("\n")
		.filter(Boolean)
		.map((line) => {
			const [added = "0", deleted = "0", path = ""] = line.split("\t");
			// A binary file shows `-`; it counts as no lines.
			return {
				added: Number(added) || 0,
				deleted: Number(deleted) || 0,
				path,
			};
		});
