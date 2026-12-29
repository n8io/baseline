// Template script: the Claude Code `PreToolUse` hook for Bash that gates `git push` (see
// docs/agents/agent-hooks.md). A push goes ahead only when all three reviews cover the code in HEAD:
// /security-review ran on exactly HEAD, and /simplify and /code-review ran on code at most 50 changed
// lines away from HEAD. agent-hook-review-record.ts wrote each tree when its skill loaded. Otherwise
// it prints what to run on stderr and exits 2, which blocks the push and tells the agent in the same
// turn.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { agentHookCommandIsPush } from "./agent-hook-command-is-push.ts";
import { agentHookGitOut } from "./agent-hook-git-out.ts";
import { agentHookInputRead } from "./agent-hook-input-read.ts";
import {
	type AgentHookReviewSkill,
	agentHookReviewState,
	agentHookReviewStateSkills,
} from "./agent-hook-review-state.ts";

const reviewChangeLimit = 50;

const reviewRecorded = (
	root: string,
	skill: AgentHookReviewSkill,
): string | null => {
	const { path } = agentHookReviewState(root, skill);
	return path !== null && existsSync(path)
		? readFileSync(path, "utf8").trim()
		: null;
};

// Added plus removed lines in `git diff --numstat`; a binary change never counts as a small fix.
const changedLines = (numstat: string): number =>
	numstat
		.split("\n")
		.filter((line) => line !== "")
		.reduce((total, line) => {
			const [added, removed] = line.split("\t");
			return added === "-" || removed === "-"
				? Number.POSITIVE_INFINITY
				: total + Number(added) + Number(removed);
		}, 0);

// /security-review must have read exactly HEAD. The quality reviews tolerate a small fix made after
// they ran, so a push after a one-line correction does not need them again.
const reviewCovers = ({
	recorded,
	root,
	skill,
	tree,
}: {
	recorded: string | null;
	root: string;
	skill: AgentHookReviewSkill;
	tree: string;
}): boolean => {
	if (recorded === null) return false;
	if (skill === "security-review") return recorded === tree;
	const numstat = agentHookGitOut(root, ["diff", "--numstat", recorded, tree]);
	return numstat !== null && changedLines(numstat) <= reviewChangeLimit;
};

export const agentHookPush = (root: string, command: string): string => {
	if (!agentHookCommandIsPush(command)) return "";
	const { tree } = agentHookReviewState(root, "security-review");
	if (tree === null) return "";
	const missing = agentHookReviewStateSkills.filter(
		(skill) =>
			!reviewCovers({
				recorded: reviewRecorded(root, skill),
				root,
				skill,
				tree,
			}),
	);
	return missing.length === 0
		? ""
		: [
				`Push blocked: the review gate is not met on HEAD. Missing or stale: ${missing.map((skill) => `/${skill}`).join(", ")}.`,
				"Run them in this order on the code you will push: /simplify, then /code-review, then /security-review last (the Skill tool).",
				"Fix what they find and commit. /security-review must match HEAD exactly; /simplify and /code-review stay valid until the code differs by more than 50 changed lines.",
				"See docs/agents/agent-hooks.md.",
			].join("\n");
};

export const agentHookPushMain = (root: string): void => {
	const { command } = agentHookInputRead();
	const message = agentHookPush(root, command ?? "");
	if (message !== "") {
		console.error(message);
		process.exit(2);
	}
};

if (import.meta.main) {
	agentHookPushMain(resolve(import.meta.dirname, ".."));
}
