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
		).toEqual({ filePath: "a.ts", stopHookActive: true });
	});

	it("treats an empty payload as no file and no stop", () => {
		expect(agentHookInputParse("")).toEqual({
			filePath: null,
			stopHookActive: false,
		});
	});
});
