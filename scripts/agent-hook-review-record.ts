// Maintainer script: the Claude Code hook that records a /security-review (see
// docs/agents/agent-hooks.md). Runs on `PreToolUse` for the Skill tool and on `UserPromptExpansion`
// for a typed `/security-review`, before the skill loads: it points a missing `origin/HEAD` at
// `origin/main`, which the skill diffs against, and writes the tree of HEAD to the review file that
// agent-hook-push.ts checks, and returns that tree. Any other skill or command is ignored (null).
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { AgentHookInput } from "./agent-hook-input-parse.ts";
import { agentHookInputRead } from "./agent-hook-input-read.ts";
import { agentHookOriginHeadSet } from "./agent-hook-origin-head-set.ts";
import { agentHookReviewState } from "./agent-hook-review-state.ts";

const skillName = "security-review";

export const agentHookReviewRecord = (
	root: string,
	input: Pick<AgentHookInput, "commandName" | "skill">,
): string | null => {
	const name = (input.skill ?? input.commandName ?? "").replace(/^\//, "");
	if (name !== skillName) return null;
	agentHookOriginHeadSet(root);
	const { path, tree } = agentHookReviewState(root);
	if (path === null || tree === null) return null;
	writeFileSync(path, `${tree}\n`);
	return tree;
};

if (import.meta.main) {
	const root = resolve(import.meta.dirname, "..");
	// `pnpm security-review-record`: for a session started outside this repository, where the hook
	// above never loads. Run it right after a real /security-review, never instead of one.
	if (process.argv.includes("--after-review")) {
		console.log(
			agentHookReviewRecord(root, { commandName: null, skill: skillName }) ??
				"",
		);
	} else {
		agentHookReviewRecord(root, agentHookInputRead());
	}
}
