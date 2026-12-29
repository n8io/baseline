// Template script: the Claude Code `PostToolUse` hook for Edit, Write and MultiEdit (see
// docs/agents/agent-hooks.md). Runs Biome format and lint on the one edited file, fixing what it
// can. Silent on success; on failure it prints what is left on stderr and exits 2, which Claude
// Code feeds back to the agent in the same turn.
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { agentHookInputRead } from "./agent-hook-input-read.ts";

export type AgentHookBiomeRun = (command: {
	args: string[];
	binary: string;
	cwd: string;
}) => { status: number | null; stderr: string; stdout: string };

const biomeRun: AgentHookBiomeRun = ({ args, binary, cwd }) =>
	spawnSync(binary, args, { cwd, encoding: "utf8" });

export const agentHookFormat = (input: {
	filePath: string;
	root: string;
	run?: AgentHookBiomeRun;
}): string => {
	const { filePath, root, run = biomeRun } = input;
	const result = run({
		args: [
			"check",
			"--write",
			"--files-ignore-unknown=true",
			"--no-errors-on-unmatched",
			"--colors=off",
			filePath,
		],
		binary: join(root, "node_modules/.bin/biome"),
		cwd: root,
	});
	return result.status === 0
		? ""
		: `Biome found problems in ${filePath} that it could not fix. Fix them, then edit again:\n${result.stdout}${result.stderr}`;
};

export const agentHookFormatMain = (root: string): void => {
	const { filePath } = agentHookInputRead();
	if (filePath !== null) {
		const message = agentHookFormat({
			filePath,
			root,
		});
		if (message !== "") {
			console.error(message);
			process.exit(2);
		}
	}
};

if (import.meta.main) {
	agentHookFormatMain(resolve(import.meta.dirname, ".."));
}
