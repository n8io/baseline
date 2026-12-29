// Maintainer script: the Claude Code `PostToolUse` hook for Edit, Write and MultiEdit (see
// docs/agents/agent-hooks.md), running the Template's format function on baseline's own root.
import { resolve } from "node:path";
import { agentHookFormat } from "../apps/app/scripts/agent-hook-format.ts";
import { agentHookInputRead } from "../apps/app/scripts/agent-hook-input-read.ts";

if (import.meta.main) {
	const { filePath } = agentHookInputRead();
	if (filePath !== null) {
		const message = agentHookFormat({
			filePath,
			root: resolve(import.meta.dirname, ".."),
		});
		if (message !== "") {
			console.error(message);
			process.exit(2);
		}
	}
}
