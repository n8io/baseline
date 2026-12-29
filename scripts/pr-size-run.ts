// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Fails when a pull request changes more than the limit of non-generated lines, so a reviewer, human or agent,
// can read it. Usage: node scripts/pr-size-run.ts [--base origin/main] [--limit 1500]
// Exit code 0: within the limit, 1: over it. Needs git history only, no network.
import { argsParse } from "../apps/app/scripts/args.ts";
import { prSizeCount } from "../apps/app/scripts/pr-size-count.ts";
import { prSizeLimit } from "../apps/app/scripts/pr-size-limit.ts";
import { prSizeExcluded } from "./pr-size-excluded.ts";
import { prSizeFilesRead } from "./pr-size-files-read.ts";

if (import.meta.main) {
	const args = argsParse({
		args: process.argv.slice(2),
		options: {
			base: { default: "origin/main", type: "string" },
			limit: { default: String(prSizeLimit), type: "string" },
		},
		usage:
			"Usage: node scripts/pr-size-run.ts [--base <ref>] [--limit <lines>]",
	});
	if (args !== undefined) {
		const limit = Number(args.values.limit);
		if (!Number.isFinite(limit)) throw new Error("--limit must be a number");
		const changed = prSizeCount(
			prSizeFilesRead(args.values.base),
			prSizeExcluded,
		);
		const over = changed > limit;
		console.log(
			over
				? `fail: ${changed} changed lines, over ${limit}: split the pull request (lockfiles, changesets and generated files do not count)`
				: `ok: ${changed} changed lines, within ${limit}`,
		);
		process.exitCode = over ? 1 : 0;
	}
}
