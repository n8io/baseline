// Maintainer script helper: true when the work in `root` is not yet on `origin/main`, either
// uncommitted changes or commits the branch has that `origin/main` lacks. A committed but broken
// change must still block the stop, so a clean tree alone is not "nothing changed".
import { spawnSync } from "node:child_process";

const gitLines = (root: string, args: string[]): string | null => {
	const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
	return result.status === 0 ? result.stdout.trim() : null;
};

export const agentHookStopIsChanged = (root: string): boolean => {
	const status = gitLines(root, ["status", "--porcelain"]);
	if (status === null) return false;
	return (
		status !== "" ||
		(gitLines(root, ["diff", "--name-only", "origin/main...HEAD"]) ?? "") !== ""
	);
};
