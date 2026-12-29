// Template script: the Claude Code hook that records a review skill run (see
// docs/agents/agent-hooks.md). Runs on `PreToolUse` for the Skill tool and on `UserPromptExpansion`
// for a typed `/simplify`, `/code-review` or `/security-review`, before the skill loads: it points a
// missing `origin/HEAD` at `origin/main`, which /security-review diffs against, and writes the tree
// of HEAD to that skill's review file, which agent-hook-push.ts checks. Any other skill is ignored (null).
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { AgentHookInput } from "./agent-hook-input-parse.ts";
import { agentHookInputRead } from "./agent-hook-input-read.ts";
import { agentHookOriginHeadSet } from "./agent-hook-origin-head-set.ts";
import {
	type AgentHookReviewSkill,
	agentHookReviewState,
	agentHookReviewStateSkills,
} from "./agent-hook-review-state.ts";

const reviewSkillOf = (name: string): AgentHookReviewSkill | null =>
	agentHookReviewStateSkills.find((skill) => skill === name) ?? null;

export const agentHookReviewRecord = (
	root: string,
	input: Pick<AgentHookInput, "commandName" | "skill">,
): string | null => {
	const skill = reviewSkillOf(
		(input.skill ?? input.commandName ?? "").replace(/^\//, ""),
	);
	if (skill === null) return null;
	agentHookOriginHeadSet(root);
	const { path, tree } = agentHookReviewState(root, skill);
	if (path === null || tree === null) return null;
	writeFileSync(path, `${tree}\n`);
	return tree;
};

// The command line and the hook both end here, so baseline's entry in its own scripts/ shares it.
export const agentHookReviewRecordMain = (
	root: string,
	argv: readonly string[],
): void => {
	// `pnpm review-record <skill>`: for a session started outside this repository, where the hook
	// above never loads. Run it right after a real review of that skill, never instead of one.
	const afterReview = argv[0] === "--after-review" ? argv[1] : undefined;
	if (afterReview !== undefined) {
		const tree = agentHookReviewRecord(root, {
			commandName: null,
			skill: afterReview,
		});
		if (tree === null) {
			console.error(
				`Not a review skill: ${afterReview}. Use one of ${agentHookReviewStateSkills.join(", ")}.`,
			);
			process.exit(1);
		}
		console.log(tree);
	} else {
		agentHookReviewRecord(root, agentHookInputRead());
	}
};

if (import.meta.main) {
	agentHookReviewRecordMain(
		resolve(import.meta.dirname, ".."),
		process.argv.slice(2),
	);
}
