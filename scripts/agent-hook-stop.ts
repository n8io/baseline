// Maintainer script: the Claude Code `Stop` hook (see docs/agents/agent-hooks.md). When files
// changed or the branch differs from `origin/main`, runs `check` and `test:unit` for the affected
// workspaces and the root `test/` unit tests the change reaches. Silent on pass; on failure it
// prints the failing lines on stderr and exits 2, which blocks the stop. A stop that already
// continued once because of this hook is let through, so a failure it cannot fix never loops.
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { agentHookInputRead } from "../apps/app/scripts/agent-hook-input-read.ts";
import { agentHookStopIsChanged } from "../apps/app/scripts/agent-hook-stop-is-changed.ts";
import { agentHookSummaryWrite } from "../apps/app/scripts/agent-hook-summary-write.ts";

export type AgentHookStopRun = (command: { args: string[]; cwd: string }) => {
	status: number | null;
	stderr: string;
	stdout: string;
};

const pnpmRun: AgentHookStopRun = ({ args, cwd }) =>
	spawnSync("pnpm", args, {
		cwd,
		encoding: "utf8",
		env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" },
	});

const commands: string[][] = [
	[
		"exec",
		"turbo",
		"run",
		"check",
		"test:unit",
		"--affected",
		"--output-logs=errors-only",
		"--log-order=grouped",
	],
	[
		"exec",
		"vitest",
		"run",
		"--config",
		"vitest.unit.config.ts",
		"--changed",
		"origin/main",
		"--passWithNoTests",
	],
];

// A clone with no `origin/main` yet falls back to the working tree.
const baseHas = (root: string): boolean =>
	spawnSync("git", ["rev-parse", "--verify", "--quiet", "origin/main"], {
		cwd: root,
	}).status === 0;

export const agentHookStop = (root: string, run = pnpmRun): string => {
	if (!agentHookStopIsChanged(root)) return "";
	const base = baseHas(root);
	const failures = commands.flatMap((args) => {
		const result = run({
			args: base ? args : args.filter((a) => a !== "origin/main"),
			cwd: root,
		});
		return result.status === 0 ? [] : [`${result.stdout}${result.stderr}`];
	});
	return failures.length === 0
		? ""
		: agentHookSummaryWrite(failures.join("\n"));
};

if (import.meta.main) {
	if (!agentHookInputRead().stopHookActive) {
		const message = agentHookStop(resolve(import.meta.dirname, ".."));
		if (message !== "") {
			console.error(message);
			process.exit(2);
		}
	}
}
