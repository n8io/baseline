// Maintainer script helper: points `origin/HEAD` at `origin/main` when a clone lacks it. Cloud
// clones often do, and /security-review diffs against `origin/HEAD`, so it fails to load without it.
import { spawnSync } from "node:child_process";

const gitOk = (root: string, args: string[]): boolean =>
	spawnSync("git", args, { cwd: root, stdio: "ignore" }).status === 0;

export const agentHookOriginHeadSet = (root: string): void => {
	if (
		!gitOk(root, ["symbolic-ref", "-q", "refs/remotes/origin/HEAD"]) &&
		gitOk(root, [
			"rev-parse",
			"--verify",
			"--quiet",
			"refs/remotes/origin/main",
		])
	) {
		gitOk(root, [
			"symbolic-ref",
			"refs/remotes/origin/HEAD",
			"refs/remotes/origin/main",
		]);
	}
};
