// Maintainer script: the git `pre-push` hook (.githooks/pre-push). The Claude Code hooks in .claude/settings.json
// load only for a session started inside this repository; this one runs on every `git push` from any
// start directory, with the same rule: /security-review ran on exactly the code in HEAD.
import { resolve } from "node:path";
import { agentHookGitPushSkip } from "./agent-hook-git-push-skip.ts";
import { agentHookPush } from "./agent-hook-push.ts";

const message = agentHookGitPushSkip(process.env)
	? ""
	: agentHookPush(resolve(import.meta.dirname, ".."), "git push");
if (message !== "") {
	console.error(
		`${message}\nSession started outside this repository? Right after a real /security-review, run \`pnpm security-review-record\`, then push.`,
	);
	process.exit(1);
}
