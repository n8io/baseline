// Maintainer script: the Claude Code `PreToolUse` hook for Bash that gates `git push` (see
// docs/agents/agent-hooks.md), running the Template's gate on baseline's own root.
import { resolve } from "node:path";
import { agentHookInputRead } from "../apps/app/scripts/agent-hook-input-read.ts";
import { agentHookPush } from "../apps/app/scripts/agent-hook-push.ts";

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
