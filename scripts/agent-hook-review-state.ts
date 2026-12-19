// Maintainer script helper: where the last /security-review is recorded and what it must match.
// `path` is a file inside the git dir (per worktree, never committed); `tree` is the tree of HEAD,
// so a review stays valid across a reworded commit but not across any change to the code. Both are
// null outside a git repository or before the first commit.
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const gitOut = (root: string, args: string[]): string | null => {
	const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
	return result.status === 0 ? result.stdout.trim() : null;
};

export const agentHookReviewState = (
	root: string,
): { path: string | null; tree: string | null } => {
	const path = gitOut(root, [
		"rev-parse",
		"--git-path",
		"claude-security-review",
	]);
	return {
		path: path === null ? null : resolve(root, path),
		tree: gitOut(root, ["rev-parse", "--verify", "--quiet", "HEAD^{tree}"]),
	};
};
