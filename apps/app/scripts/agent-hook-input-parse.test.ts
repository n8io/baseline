import { describe, expect, it } from "vitest";
import { agentHookInputParse } from "./agent-hook-input-parse.ts";

describe("agentHookInputParse", () => {
	it("reads the edited file and the stop flag from the hook payload", () => {
		expect(
			agentHookInputParse(
				JSON.stringify({
					stop_hook_active: true,
					tool_input: { file_path: "a.ts" },
				}),
			),
		).toEqual({
			command: null,
			commandName: null,
			filePath: "a.ts",
			skill: null,
			stopHookActive: true,
		});
	});

	it("treats an empty payload as no file and no stop", () => {
		expect(agentHookInputParse("")).toEqual({
			command: null,
			commandName: null,
			filePath: null,
			skill: null,
			stopHookActive: false,
		});
	});

	it("reads the Bash command, the Skill tool's skill and a typed command's name", () => {
		expect(
			agentHookInputParse(
				JSON.stringify({
					tool_input: { command: "git push", skill: "security-review" },
				}),
			),
		).toMatchObject({ command: "git push", skill: "security-review" });
		expect(
			agentHookInputParse(JSON.stringify({ command_name: "security-review" }))
				.commandName,
		).toBe("security-review");
	});
});
