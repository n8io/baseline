import { expect, it } from "vitest";
import { mcpBudget } from "./mcp-budget.ts";
import type { McpToolListed } from "./mcp-tool-listed.ts";
import { mcpToolsBudgetCheck } from "./mcp-tools-budget-check.ts";

const tool = (name: string, description = "Get one foo."): McpToolListed => ({
	annotations: { openWorldHint: false, readOnlyHint: true },
	description,
	inputSchema: { type: "object" },
	name,
});

it("passes a small list", () => {
	expect(mcpToolsBudgetCheck([tool("fooGet"), tool("fooList")])).toEqual([]);
});

it("names a tool whose description is padded", () => {
	const problems = mcpToolsBudgetCheck([
		tool("fooGet", "x".repeat(mcpBudget.toolBytes)),
	]);
	expect(problems).toHaveLength(1);
	expect(problems[0]).toContain("tool fooGet takes");
});

it("holds the whole list to a budget only when it is given one", () => {
	const many = Array.from({ length: 60 }, (_, index) =>
		tool(`fooGet${index}`, "y".repeat(100)),
	);
	expect(mcpToolsBudgetCheck(many)).toEqual([]);
	expect(mcpToolsBudgetCheck(many, { toolsBytes: null })).toEqual([]);
	const problems = mcpToolsBudgetCheck(many, { toolsBytes: 6000 });
	expect(problems).toHaveLength(1);
	expect(problems[0]).toMatch(
		/tools\/list takes \d+ bytes, over the 6000 budget/,
	);
});
