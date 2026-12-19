// Maintainer script helper: true when the work in `root` is not yet on `origin/main`, either
// uncommitted changes or commits the branch has that `origin/main` lacks. A committed but broken
// change must still block the stop, so a clean tree alone is not "nothing changed".
import { agentHookGitOut } from "./agent-hook-git-out.ts";

export const agentHookStopIsChanged = (root: string): boolean => {
	const status = agentHookGitOut(root, ["status", "--porcelain"]);
	if (status === null) return false;
	return (
		status !== "" ||
		(agentHookGitOut(root, ["diff", "--name-only", "origin/main...HEAD"]) ??
			"") !== ""
	);
};
