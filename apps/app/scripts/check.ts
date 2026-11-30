// pnpm check: generates what the checks read (env types, route types), then runs Biome and tsc
// and reports both, so one run shows every failure instead of the first. Exits non-zero when
// either failed. Route types are wiped just before they are generated, so a deleted page leaves no
// stale type behind and a failed codegen leaves the old ones.
import { spawnSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { argsParse } from "./args.ts";

type Step = { args: string[]; command: string };

// Generators stop the run when they fail (nothing downstream can be trusted); checks never do.
export const checksPlanCreate = ({
	biomeTargets = ["."],
	uiIs,
}: {
	biomeTargets?: string[];
	uiIs: boolean;
}): { checks: Step[]; generators: Step[] } => ({
	generators: [
		{ command: "varlock", args: ["codegen"] },
		...(uiIs ? [{ command: "react-router", args: ["typegen"] }] : []),
	],
	checks: [
		// An empty list means this check changed no file Biome reads, so Biome has nothing to check.
		...(biomeTargets.length > 0
			? [{ command: "biome", args: ["check", ...biomeTargets] }]
			: []),
		// Incremental: tsc reuses the last run's build info, so a check after one removal type-checks only
		// what that removal changed. tsc still checks every file it must; a file it can't reuse, it checks.
		{
			command: "tsc",
			args: [
				"--noEmit",
				"--incremental",
				"--tsBuildInfoFile",
				"node_modules/.cache/check/tsc.tsbuildinfo",
			],
		},
	],
});

export const checksRun = ({
	plan,
	stepRun,
}: {
	plan: ReturnType<typeof checksPlanCreate>;
	stepRun: (step: Step) => number;
}): { failed: string[] } => {
	for (const step of plan.generators) {
		if (stepRun(step) !== 0) return { failed: [step.command] };
	}
	const failed: string[] = [];
	for (const step of plan.checks) {
		if (stepRun(step) !== 0) failed.push(step.command);
	}
	return { failed };
};

const usage = `Usage: pnpm check

Generates env and route types, then runs Biome and tsc and reports both.

  -h, --help  this help`;

// The file types Biome checks. Biome fails when none of the paths it is given is one of these, so a
// changed lockfile or doc must not reach it.
const biomeReads = /\.(?:[cm]?[jt]sx?|jsonc?|css)$/;

// The files git reports as changed or new, for Biome. API_ONLY_LOOP (set by the api-only render's
// removal loop) limits Biome to them: the loop starts from a clean tree, so a file the removal did not
// change was already clean. Without it, Biome checks the whole tree.
const biomeTargetsOf = (): string[] => {
	if (process.env["API_ONLY_LOOP"] !== "1") return ["."];
	const status = spawnSync(
		"git",
		["status", "--porcelain", "--untracked-files=all"],
		{
			encoding: "utf8",
		},
	).stdout;
	return status
		.split("\n")
		.filter(
			(line) =>
				line.length > 3 && !line.startsWith(" D") && !line.startsWith("D "),
		)
		.map((line) => line.slice(3).split(" -> ").at(-1) ?? "")
		.filter((path) => biomeReads.test(path));
};

const main = () => {
	if (argsParse({ options: {}, usage }) === undefined) return;
	const uiIs = existsSync("react-router.config.ts");
	const { failed } = checksRun({
		plan: checksPlanCreate({ biomeTargets: biomeTargetsOf(), uiIs }),
		stepRun: (step) => {
			if (step.command === "react-router") {
				rmSync(".react-router/types", { force: true, recursive: true });
			}
			// The exit status is what checksRun reports, so this runs through spawnSync, not processRun.
			const result = spawnSync(step.command, step.args, { stdio: "inherit" });
			if (result.error) console.error(result.error.message);
			return result.status ?? 1;
		},
	});
	if (failed.length > 0) {
		console.error(`check failed: ${failed.join(", ")}`);
		process.exitCode = 1;
	}
};

if (import.meta.main) main();
