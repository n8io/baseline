// Maintainer script: the Claude Code `PostToolUse` hook for Edit, Write and MultiEdit (see
// docs/agents/agent-hooks.md), running the Template's hook on baseline's own root.
import { resolve } from "node:path";
import { agentHookFormatMain } from "../apps/app/scripts/agent-hook-format.ts";

if (import.meta.main) {
	agentHookFormatMain(resolve(import.meta.dirname, ".."));
}
