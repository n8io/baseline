// Maintainer script: the git `pre-push` hook (.githooks/pre-push). The Claude Code hooks in .claude/settings.json
// load only for a session started inside this repository; this one runs on every `git push` from any
// start directory, with the same rule: /security-review ran on exactly the code in HEAD.
import { resolve } from "node:path";
import { agentHookGitPushIsSkipped } from "./agent-hook-git-push-is-skipped.ts";
import { agentHookPush } from "./agent-hook-push.ts";

const message = agentHookGitPushIsSkipped(process.env)
	? ""
	: agentHookPush(resolve(import.meta.dirname, ".."), "git push");
if (message !== "") {
	console.error(
		`${message}\nSession started outside this repository? Right after each real review, run \`pnpm review-record <skill>\` (simplify, code-review or security-review), then push.`,
	);
	process.exit(1);
}
