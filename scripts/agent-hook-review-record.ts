// Maintainer script: the Claude Code hook that records a review skill run, and `pnpm review-record`
// (see docs/agents/agent-hooks.md), running the Template's recorder on baseline's own root.
import { resolve } from "node:path";
import { agentHookReviewRecordMain } from "../apps/app/scripts/agent-hook-review-record.ts";

if (import.meta.main) {
	agentHookReviewRecordMain(
		resolve(import.meta.dirname, ".."),
		process.argv.slice(2),
	);
}
