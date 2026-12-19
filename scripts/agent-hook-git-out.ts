// Maintainer script helper: runs git in `root` with no shell and returns its trimmed stdout, or null when
// git fails.
import { spawnSync } from "node:child_process";

export const agentHookGitOut = (
	root: string,
	args: string[],
): string | null => {
	const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
	return result.status === 0 ? result.stdout.trim() : null;
};
