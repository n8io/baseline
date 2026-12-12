import { describe, expect, it } from "vitest";
import { agentHookSummaryWrite } from "./agent-hook-summary-write.ts";

describe("agentHookSummaryWrite", () => {
	it("keeps the failing lines of a failed run", () => {
		const summary = agentHookSummaryWrite(
			["noise", "FAIL foo.test.ts > does a thing", "more noise"].join("\n"),
		);
		expect(summary).toContain("FAIL foo.test.ts > does a thing");
		expect(summary).not.toContain("noise");
	});
});
