// What the Template's own tools cost an MCP client: the whole tools/list stays small.
import { mcpToolsBudgetCheck } from "@n8io/baseline-mcp";
import { expect, it } from "vitest";
import { integrationMcpServerUse } from "./integration-mcp.ts";

const { toolsList } = integrationMcpServerUse();

it("keeps the Template's whole tools/list inside 6000 bytes", async () => {
	const tools = await toolsList();
	expect(tools.length).toBeGreaterThan(0);
	expect(mcpToolsBudgetCheck(tools, { toolsBytes: 6000 })).toEqual([]);
});
