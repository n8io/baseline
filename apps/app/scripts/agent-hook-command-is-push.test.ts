import { describe, expect, it } from "vitest";
import { agentHookCommandIsPush } from "./agent-hook-command-is-push.ts";

describe("agentHookCommandIsPush", () => {
	it.each([
		"git push -u origin claude/topic",
		"cd /repo && git push",
		"git -C /repo push origin topic",
		"git -c core.x=y push",
		"git commit -m x; git push",
		"/usr/bin/git push",
		'bash -c "git push"',
		"git --git-dir .git push origin topic",
	])("finds the push in %s", (command) => {
		expect(agentHookCommandIsPush(command)).toBe(true);
	});

	it.each([
		"git status",
		"git commit -m 'push it'",
		"echo git pushed",
		"pnpm push",
		"gh api repos/acme/app/pulls",
	])("finds no push in %s", (command) => {
		expect(agentHookCommandIsPush(command)).toBe(false);
	});
});
