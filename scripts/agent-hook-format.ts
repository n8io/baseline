// Maintainer script: the Claude Code `PostToolUse` hook for Edit, Write and MultiEdit (see
// docs/agents/agent-hooks.md). Runs Biome format and lint on the one edited file, fixing what it
// can. Silent on success; on failure it prints what is left on stderr and exits 2, which Claude
// Code feeds back to the agent in the same turn.
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { agentHookInputRead } from "./agent-hook-input-read.ts";

export const agentHookFormat = (root: string, filePath: string): string => {
	const result = spawnSync(
		join(root, "node_modules/.bin/biome"),
		[
			"check",
			"--write",
			"--files-ignore-unknown=true",
			"--no-errors-on-unmatched",
			"--colors=off",
			filePath,
		],
		{ cwd: root, encoding: "utf8" },
	);
	return result.status === 0
		? ""
		: `Biome found problems in ${filePath} that it could not fix. Fix them, then edit again:\n${result.stdout}${result.stderr}`;
};

if (import.meta.main) {
	const { filePath } = agentHookInputRead();
	if (filePath !== null) {
		const message = agentHookFormat(
			resolve(import.meta.dirname, ".."),
			filePath,
		);
		if (message !== "") {
			console.error(message);
			process.exit(2);
		}
	}
}
