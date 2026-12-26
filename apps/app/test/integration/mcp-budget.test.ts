// What this app's tools cost an MCP client: each tool in the real tools/list against `mcpBudget`.
import { mcpBudget, mcpToolsBudgetCheck } from "@n8io/baseline-mcp";
import { describe, expect, it } from "vitest";
import { integrationMcpServerUse } from "./integration-mcp.ts";

const { toolsList } = integrationMcpServerUse();

// A tool that needs more than `mcpBudget.toolBytes`, by name, with the bytes it may take instead: one whose
// call takes a nested body or a long enum, after its summary is short.
const toolBytes: Record<string, number> = {};

// The most bytes the whole list may take. Null sets no limit; a number holds the app to it.
const toolsBytes: number | null = null;

describe("MCP token budget", () => {
	it("keeps every tool inside its byte budget, and the list inside one that is set", async () => {
		expect(
			mcpToolsBudgetCheck(await toolsList(), { toolBytes, toolsBytes }),
		).toEqual([]);
	});

	it("shows no title and no description longer than the limit", async () => {
		for (const tool of await toolsList()) {
			expect(tool.annotations).not.toHaveProperty("title");
			expect(tool.description.length).toBeLessThanOrEqual(
				mcpBudget.descriptionChars,
			);
		}
	});
});
