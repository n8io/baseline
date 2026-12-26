import { mcpBudget } from "./mcp-budget.ts";
import type { McpToolListed } from "./mcp-tool-listed.ts";

const bytesOf = (value: unknown): number =>
	new TextEncoder().encode(JSON.stringify(value)).length;

/**
 * What `tools` costs a client, one line for each limit it breaks and none when it fits. Every tool
 * is held to `mcpBudget.toolBytes`; the whole list only to `toolsBytes`, when it is given. Sizes are
 * the bytes of the JSON a client reads in `tools/list`.
 */
export const mcpToolsBudgetCheck = (
	tools: readonly McpToolListed[],
	limits?: { toolsBytes?: number | null } | null,
): readonly string[] => [
	...tools
		.map((tool) => ({ bytes: bytesOf(tool), name: tool.name }))
		.filter(({ bytes }) => bytes > mcpBudget.toolBytes)
		.map(
			({ bytes, name }) =>
				`tool ${name} takes ${bytes} bytes in tools/list, over the ${mcpBudget.toolBytes} budget; shorten its summary or trim its parameters`,
		),
	...(limits?.toolsBytes != null && bytesOf(tools) > limits.toolsBytes
		? [
				`tools/list takes ${bytesOf(tools)} bytes, over the ${limits.toolsBytes} budget; expose fewer tools or shorten them`,
			]
		: []),
];
