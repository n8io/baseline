// What the Template's own tools cost an MCP client: the real tools/list against the byte budgets.
import { mcpBudget, mcpToolsBudgetCheck } from "@n8io/baseline-mcp";
import { describe, expect, it } from "vitest";
import {
	integrationMcpServerUse,
	integrationMcpTokenCreate,
} from "./integration-mcp.ts";

const { rpc, server } = integrationMcpServerUse();

const toolsList = async () => {
	const res = await rpc({
		message: { id: 1, jsonrpc: "2.0", method: "tools/list" },
		token: await integrationMcpTokenCreate({ scopes: [], url: server.url }),
	});
	return (
		(await res.json()) as {
			result: { tools: Parameters<typeof mcpToolsBudgetCheck>[0] };
		}
	).result.tools;
};

describe("MCP token budget on the Template's tools", () => {
	it("keeps every tool and the whole list inside the byte budgets", async () => {
		const tools = await toolsList();
		console.log(
			"LISTBYTES",
			JSON.stringify(tools).length,
			JSON.stringify(tools.map((t) => JSON.stringify(t).length)),
		);
		expect(tools.length).toBeGreaterThan(0);
		expect(mcpToolsBudgetCheck(tools)).toEqual([]);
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
