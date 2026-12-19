// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Checks a branch before its pull request opens, with no model: size, changeset and whether a model review is
// worth running. With --body-file it also runs the body checks CI runs (`pr-tier`, `pr-evidence`) on that file, so a
// body fails here, not after the push. Usage: node scripts/pre-pr.ts [--base origin/main] [--body-file body.md]
// Exit code 0: nothing failed (read the lines for warnings), 1: a check failed.
import { readFileSync } from "node:fs";
import { prEvidenceCheck } from "./pr-evidence-check.ts";
import { prPreArgsRead } from "./pr-pre-args-read.ts";
import { type PrPreLine, prPreCheck } from "./pr-pre-check.ts";
import { prSizeFilesRead } from "./pr-size-files-read.ts";
import { prTierCheck } from "./pr-tier-check.ts";

if (import.meta.main) {
	const args = prPreArgsRead(process.argv.slice(2));
	if (args !== undefined) {
		const files = prSizeFilesRead(args.base);
		const body =
			args.bodyFile === "" ? "" : readFileSync(args.bodyFile, "utf8");
		const lines: PrPreLine[] = [
			...prPreCheck(files),
			...(args.bodyFile === ""
				? []
				: [
						...prTierCheck({ body, paths: files.map((f) => f.path) }),
						...prEvidenceCheck(body),
					].map((text) => ({ level: "fail" as const, text }))),
		];
		for (const { level, text } of lines) console.log(`${level}: ${text}`);
		process.exitCode = lines.some((l) => l.level === "fail") ? 1 : 0;
	}
}
