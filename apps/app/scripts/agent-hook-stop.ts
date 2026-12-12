// Template script: the Claude Code `Stop` hook (see docs/agents/agent-hooks.md). When files
// changed, runs `pnpm check` and `pnpm test --changed` (the unit tests the change reaches). Silent on pass; on failure it
// prints the failing lines on stderr and exits 2, which blocks the stop. A stop that already
// continued once because of this hook is let through, so a failure it cannot fix never loops.
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { agentHookInputRead } from "./agent-hook-input-read.ts";
import { agentHookSummaryWrite } from "./agent-hook-summary-write.ts";

export const agentHookStop = (root: string): string => {
	const changed = spawnSync("git", ["status", "--porcelain"], {
		cwd: root,
		encoding: "utf8",
	});
	if (changed.status !== 0 || changed.stdout.trim() === "") return "";
	const env = { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" };
	const failures = [["check"], ["test", "--changed"]].flatMap((args) => {
		const result = spawnSync("pnpm", args, {
			cwd: root,
			encoding: "utf8",
			env,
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
