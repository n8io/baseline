// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Checks a branch before its pull request opens, with no model: size, changeset and whether a model review is
// worth running. Usage: node scripts/pre-pr.ts [--base origin/main]
// Exit code 0: nothing failed (read the lines for warnings), 1: a check failed.
import { execFileSync } from "node:child_process";
import { prPreArgsRead } from "./pr-pre-args-read.ts";
import { type PrPreFile, prPreCheck } from "./pr-pre-check.ts";

const filesRead = (base: string): PrPreFile[] =>
	execFileSync("git", ["diff", "--numstat", "--no-renames", `${base}...HEAD`], {
		encoding: "utf8",
	})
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

if (import.meta.main) {
	const args = prPreArgsRead(process.argv.slice(2));
	if (args !== undefined) {
		const lines = prPreCheck(filesRead(args.base));
		for (const { level, text } of lines) console.log(`${level}: ${text}`);
		process.exitCode = lines.some((l) => l.level === "fail") ? 1 : 0;
	}
}
