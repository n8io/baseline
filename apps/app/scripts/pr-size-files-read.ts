// Template script: part of the agent workflow every Project starts with.
// The files a branch changes against a base, with their added and deleted lines.
import { execFileSync } from "node:child_process";
import type { PrSizeFile } from "./pr-size-count.ts";

const gitDiff = (base: string, flags: string[]): string =>
	execFileSync("git", ["diff", ...flags, "--no-renames", `${base}...HEAD`], {
		encoding: "utf8",
		maxBuffer: 1 << 28,
	});

export const prSizeFilesRead = (base: string): PrSizeFile[] => {
	const created = new Set(
		gitDiff(base, ["--name-only", "--diff-filter=A"]).split("\n"),
	);
	return gitDiff(base, ["--numstat"])
		.split("\n")
		.filter(Boolean)
		.map((line) => {
			const [added = "0", deleted = "0", path = ""] = line.split("\t");
			// A binary file shows `-`; it counts as no lines.
			return {
				added: Number(added) || 0,
				created: created.has(path),
				deleted: Number(deleted) || 0,
				path,
			};
		});
};
