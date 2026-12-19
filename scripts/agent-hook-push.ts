// Maintainer script: the Claude Code `PreToolUse` hook for Bash that gates `git push` (see
// docs/agents/agent-hooks.md). A push goes ahead only when /security-review ran on exactly the code
// in HEAD: agent-hook-review-record.ts wrote HEAD's tree when the skill loaded. Otherwise it prints
// why on stderr and exits 2, which blocks the push and tells the agent in the same turn.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { agentHookCommandIsPush } from "./agent-hook-command-is-push.ts";
import { agentHookInputRead } from "./agent-hook-input-read.ts";
import { agentHookReviewState } from "./agent-hook-review-state.ts";

export const agentHookPush = (root: string, command: string): string => {
	if (!agentHookCommandIsPush(command)) return "";
	const { path, tree } = agentHookReviewState(root);
	if (path === null || tree === null) return "";
	const reviewed = existsSync(path) ? readFileSync(path, "utf8").trim() : "";
	return reviewed === tree
		? ""
		: [
				"Push blocked: /security-review has not run on the code in HEAD.",
				"Commit everything, then run /security-review (the Skill tool, skill `security-review`).",
				"Fix what it finds and commit; a fix changes the code, so run /security-review again, then push.",
				"See docs/agents/agent-hooks.md.",
			].join("\n");
};

if (import.meta.main) {
	const { command } = agentHookInputRead();
	const message = agentHookPush(
		resolve(import.meta.dirname, ".."),
		command ?? "",
	);
	if (message !== "") {
		console.error(message);
		process.exit(2);
	}
}
