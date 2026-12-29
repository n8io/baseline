// Maintainer script: the Claude Code `PreToolUse` hook for Bash that gates `git push` (see
// docs/agents/agent-hooks.md), running the Template's gate on baseline's own root.
import { resolve } from "node:path";
import { agentHookPushMain } from "../apps/app/scripts/agent-hook-push.ts";

if (import.meta.main) {
	agentHookPushMain(resolve(import.meta.dirname, ".."));
}
