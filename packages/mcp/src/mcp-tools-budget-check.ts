import { mcpBudget } from "./mcp-budget.ts";
import type { McpToolListed } from "./mcp-tool-listed.ts";

const bytesOf = (value: unknown): number =>
	new TextEncoder().encode(JSON.stringify(value)).length;

/**
 * What `tools` costs a client against `mcpBudget`, one line for each limit it breaks and none when
 * it fits: the largest tool is named with its size, and so is the whole list. Sizes are the bytes
 * of the JSON a client reads in `tools/list`.
 */
export const mcpToolsBudgetCheck = (
	tools: readonly McpToolListed[],
): readonly string[] => [
	...tools
		.map((tool) => ({ bytes: bytesOf(tool), name: tool.name }))
		.filter(({ bytes }) => bytes > mcpBudget.toolBytes)
		.map(
			({ bytes, name }) =>
				`tool ${name} takes ${bytes} bytes in tools/list, over the ${mcpBudget.toolBytes} budget; shorten its summary or trim its parameters`,
		),
	...(bytesOf(tools) > mcpBudget.toolsBytes
		? [
				`tools/list takes ${bytesOf(tools)} bytes, over the ${mcpBudget.toolsBytes} budget; expose fewer tools or shorten them`,
			]
		: []),
];
