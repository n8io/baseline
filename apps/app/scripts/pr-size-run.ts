// Template script: part of the agent workflow every Project starts with.
// Fails when a pull request changes more than the limit of non-generated lines, so a reviewer, human or agent,
// can read it. Usage: node scripts/pr-size-run.ts [--base origin/main] [--limit 1500]
// Exit code 0: within the limit, 1: over it. Needs git history only, no network.
import { argsParse } from "./args.ts";
import { prSizeCount } from "./pr-size-count.ts";
import { prSizeFilesRead } from "./pr-size-files-read.ts";
import { prSizeLimit } from "./pr-size-limit.ts";
import { prSizeUpgradeHasNewRelease } from "./pr-size-upgrade.ts";
import { templateBaseMissing } from "./template-base-missing.ts";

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
		const missing = templateBaseMissing({
			base: args.values.base,
			directory: ".",
		});
		if (missing !== null) {
			console.log(`ok: skipped: ${missing}`);
		} else if (prSizeUpgradeHasNewRelease(args.values.base)) {
			console.log(
				"ok: a Template upgrade (`.template.json` moves to a newer release) has no size limit",
			);
		} else {
			const changed = prSizeCount(prSizeFilesRead(args.values.base));
			const over = changed > limit;
			console.log(
				over
					? `fail: ${changed} changed lines, over ${limit}: split the pull request (lockfiles, changesets and generated files do not count)`
					: `ok: ${changed} changed lines, within ${limit}`,
			);
			process.exitCode = over ? 1 : 0;
		}
	}
}
