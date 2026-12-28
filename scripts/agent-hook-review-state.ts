// Maintainer script helper: where each review skill's last run is recorded and what it must match.
// `path` is a file inside the git dir (per worktree, never committed), one per skill; `tree` is the
// tree of HEAD at the time the skill loaded, so a reworded commit keeps a review. Both are null
// outside a git repository or before the first commit.
import { resolve } from "node:path";
import { agentHookGitOut } from "./agent-hook-git-out.ts";

export const agentHookReviewStateSkills = [
	"simplify",
	"code-review",
	"security-review",
] as const;

export type AgentHookReviewSkill = (typeof agentHookReviewStateSkills)[number];

export const agentHookReviewState = (
	root: string,
	skill: AgentHookReviewSkill,
): { path: string | null; tree: string | null } => {
	const path = agentHookGitOut(root, [
		"rev-parse",
		"--git-path",
		`claude-review-${skill}`,
	]);
	return {
		path: path === null ? null : resolve(root, path),
		tree: agentHookGitOut(root, [
			"rev-parse",
			"--verify",
			"--quiet",
			"HEAD^{tree}",
		]),
	};
};
