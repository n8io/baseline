// What this app's tools cost an MCP client: each tool in the real tools/list against `mcpBudget`.
import { mcpBudget, mcpToolsBudgetCheck } from "@n8io/baseline-mcp";
import { describe, expect, it } from "vitest";
import { integrationMcpServerUse } from "./integration-mcp.ts";

const { toolsList } = integrationMcpServerUse();

// The most bytes the whole list may take. Null sets no limit; a number holds the app to it.
const toolsBytes: number | null = null;

describe("MCP token budget", () => {
	it("keeps every tool inside its byte budget, and the list inside one that is set", async () => {
		expect(mcpToolsBudgetCheck(await toolsList(), { toolsBytes })).toEqual([]);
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
