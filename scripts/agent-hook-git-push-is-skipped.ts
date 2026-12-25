// Maintainer script helper: whether the git `pre-push` hook stands aside. It does inside a GitHub Actions
// run, where a bot workflow (security-fix, quality-ratchet-lower, service-images) pushes its branch and
// the pull request that follows runs every check. The review gate is for an agent session's own pushes.
export const agentHookGitPushIsSkipped = (
	env: Readonly<Record<string, string | undefined>>,
): boolean => env["GITHUB_ACTIONS"] === "true";
