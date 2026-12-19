// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Fails when a Package's log calls break the logging rules: info or debug outside a boot or a stop, an error log without
// `err`, a missing boot line, a URL in a log, or a warn or error that does not say what happened and what the system does next.
// Usage: node scripts/packages-logging-check.ts   Exit code 0: none, 1: a problem.
import { packagesLoggingProblems } from "./packages-logging-problems.ts";
import { packagesLoggingSourcesRead } from "./packages-logging-sources-read.ts";

if (import.meta.main) {
	const problems = packagesLoggingProblems(packagesLoggingSourcesRead());
	for (const problem of problems) console.log(`fail: ${problem}`);
	console.log(`${problems.length} Package logging problems`);
	process.exitCode = problems.length > 0 ? 1 : 0;
}
