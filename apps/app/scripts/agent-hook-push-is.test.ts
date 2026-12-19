import { describe, expect, it } from "vitest";
import { agentHookPushIs } from "./agent-hook-push-is.ts";

describe("agentHookPushIs", () => {
	it.each([
		"git push -u origin claude/topic",
		"cd /repo && git push",
		"git -C /repo push origin topic",
		"git -c core.x=y push",
		"git commit -m x; git push",
	])("finds the push in %s", (command) => {
		expect(agentHookPushIs(command)).toBe(true);
	});

	it.each([
		"git status",
		"git commit -m 'push it'",
		"echo git pushed",
		"pnpm push",
	])("finds no push in %s", (command) => {
		expect(agentHookPushIs(command)).toBe(false);
	});
});
