// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Fails a pull request that loosens a quality floor against the base branch: a higher count in quality-ratchet.json,
// a lower Stryker `break`, more suppression comments, or a suppression of noSkippedTests or noFocusedTests.
// Run it from the base branch's copy, so a pull request cannot relax its own check.
// Usage: node scripts/quality-base-run.ts [--base origin/main]. Needs git history only, no network.
import { execFileSync } from "node:child_process";
import { argsParse } from "../apps/app/scripts/args.ts";
import {
	type QualityBaseSide,
	qualityBaseCompare,
} from "./quality-base-compare.ts";
import {
	qualitySuppressions,
	qualitySuppressionsBanned,
} from "./quality-suppressions.ts";

const git = (args: string[]): string => {
	try {
		return execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 28 });
	} catch (error) {
		// git grep exits 1 with no match; git show fails on a file the ref lacks. Anything else is a broken run.
		if (
			args[0] === "show" ||
			(typeof error === "object" &&
				error !== null &&
				"status" in error &&
				error.status === 1)
		) {
			return "";
		}
		throw error;
	}
};
const sources = ["*.ts", "*.tsx", "*.mts", "*.cts", "*.js", "*.mjs"];
const grep = (ref: string, pattern: string): string[] =>
	git(["grep", "-I", "-E", pattern, ref, "--", ...sources])
		.split("\n")
		.filter(Boolean);

const side = (ref: string): QualityBaseSide => ({
	ratchet: JSON.parse(git(["show", `${ref}:quality-ratchet.json`]) || "{}"),
	strykerBreaks: Object.fromEntries(
		git(["ls-tree", "-r", "--name-only", ref])
			.split("\n")
			.filter((path) => /(^|\/)stryker[^/]*\.mjs$/.test(path))
			.flatMap((path) => {
				const found = git(["show", `${ref}:${path}`])
					.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")
					.match(/\bbreak\s*:\s*(\d+)/);
				return found?.[1] === undefined ? [] : [[path, Number(found[1])]];
			}),
	),
	suppressions: Object.fromEntries(
		Object.entries(qualitySuppressions).map(([name, pattern]) => [
			name,
			grep(ref, pattern).length,
		]),
	),
});

if (import.meta.main) {
	const args = argsParse({
		args: process.argv.slice(2),
		options: { base: { default: "origin/main", type: "string" } },
		usage: "Usage: node scripts/quality-base-run.ts [--base <ref>]",
	});
	if (args !== undefined) {
		// A base that does not resolve must fail the run, not read as an empty floor.
		git(["rev-parse", "--verify", `${args.values.base}^{commit}`]);
		const problems = [
			...qualityBaseCompare({
				base: side(args.values.base),
				head: side("HEAD"),
			}),
			...grep("HEAD", qualitySuppressionsBanned).map(
				(line) =>
					`${line.replace(/^HEAD:/, "")}: do not suppress a skipped- or focused-test rule`,
			),
		];
		for (const problem of problems) console.log(`fail: ${problem}`);
		if (problems.length === 0) console.log("ok: no quality floor loosened");
		process.exitCode = problems.length > 0 ? 1 : 0;
	}
}
