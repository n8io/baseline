// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Checks a branch before its pull request opens, with no model: size, changeset and whether a model review is
// worth running. Usage: node scripts/pre-pr.ts [--base origin/main]
// Exit code 0: nothing failed (read the lines for warnings), 1: a check failed.
import { prPreArgsRead } from "./pr-pre-args-read.ts";
import { prPreCheck } from "./pr-pre-check.ts";
import { prSizeFilesRead } from "./pr-size-files-read.ts";

if (import.meta.main) {
	const args = prPreArgsRead(process.argv.slice(2));
	if (args !== undefined) {
		const lines = prPreCheck(prSizeFilesRead(args.base));
		for (const { level, text } of lines) console.log(`${level}: ${text}`);
		process.exitCode = lines.some((l) => l.level === "fail") ? 1 : 0;
	}
}
