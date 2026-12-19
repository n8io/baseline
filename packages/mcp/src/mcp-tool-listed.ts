import type { McpTool } from "./mcp-tool.ts";

/** A tool as `tools/list` shows it: the contract's fields without how the Template runs it. */
export type McpToolListed = Omit<McpTool, "access" | "operation">;

/** `tool` as a client sees it in `tools/list`, without `access` and `operation`. */
export const mcpToolListed = (tool: McpTool): McpToolListed => {
	const { access, operation, ...listed } = tool;
	return listed;
};
