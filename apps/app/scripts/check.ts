// pnpm check: generates what the checks read (env types, route types), then runs Biome and tsc at
// the same time and reports both, so one run shows every failure instead of the first. Exits non-zero when
// either failed. Route types are wiped just before they are generated, so a deleted page leaves no
// stale type behind and a failed codegen leaves the old ones.
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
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

export const checksRun = async ({
	checkRun,
	generatorRun,
	plan,
}: {
	checkRun: (step: Step) => Promise<number>;
	generatorRun: (step: Step) => number;
	plan: ReturnType<typeof checksPlanCreate>;
}): Promise<{ failed: string[] }> => {
	for (const step of plan.generators) {
		if (generatorRun(step) !== 0) return { failed: [step.command] };
	}
	const statuses = await Promise.all(plan.checks.map(checkRun));
	return {
		failed: plan.checks
			.filter((_step, index) => statuses[index] !== 0)
			.map((step) => step.command),
	};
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

// The exit status is what checksRun reports, so these use child_process, not processRun.
const generatorRun = ({ args, command }: Step): number => {
	if (command === "react-router") {
		rmSync(".react-router/types", { force: true, recursive: true });
	}
	const result = spawnSync(command, args, { stdio: "inherit" });
	if (result.error) console.error(result.error.message);
	return result.status ?? 1;
};

// A pipe turns a check's colors off, so a terminal asks for them.
const colorArgs: Record<string, string[]> = {
	biome: ["--colors=force"],
	tsc: ["--pretty"],
};

// A check's output is printed whole when it ends, so the two reports never mix.
const checkRun = async ({ args, command }: Step): Promise<number> => {
	const colors = process.stdout.isTTY ? (colorArgs[command] ?? []) : [];
	const child = spawn(command, [...args, ...colors], {
		stdio: ["ignore", "pipe", "pipe"],
	});
	const output: Buffer[] = [];
	child.stdout.on("data", (chunk: Buffer) => output.push(chunk));
	child.stderr.on("data", (chunk: Buffer) => output.push(chunk));
	try {
		const [status] = (await once(child, "close")) as [number | null];
		process.stdout.write(Buffer.concat(output));
		return status ?? 1;
	} catch (error) {
		console.error((error as Error).message);
		return 1;
	}
};

const main = async () => {
	if (argsParse({ options: {}, usage }) === undefined) return;
	const uiIs = existsSync("react-router.config.ts");
	const { failed } = await checksRun({
		checkRun,
		generatorRun,
		plan: checksPlanCreate({ biomeTargets: biomeTargetsOf(), uiIs }),
	});
	if (failed.length > 0) {
		console.error(`check failed: ${failed.join(", ")}`);
		process.exitCode = 1;
	}
};

if (import.meta.main) await main();
