import { mcpBudget } from "./mcp-budget.ts";
import type { McpToolListed } from "./mcp-tool-listed.ts";

const bytesOf = (value: unknown): number =>
	new TextEncoder().encode(JSON.stringify(value)).length;

/**
 * What `tools` costs a client, one line for each limit it breaks and none when it fits. Every tool
 * is held to `mcpBudget.toolBytes`, or to its own number in `toolBytes`, by name; the whole list only
 * to `toolsBytes`, when it is given. Sizes are the bytes of the JSON a client reads in `tools/list`.
 */
export const mcpToolsBudgetCheck = (
	tools: readonly McpToolListed[],
	limits?: {
		toolBytes?: Readonly<Record<string, number>> | null;
		toolsBytes?: number | null;
	} | null,
): readonly string[] => [
	...tools
		.map((tool) => ({
			budget: limits?.toolBytes?.[tool.name] ?? mcpBudget.toolBytes,
			bytes: bytesOf(tool),
			name: tool.name,
		}))
		.filter(({ budget, bytes }) => bytes > budget)
		.map(
			({ budget, bytes, name }) =>
				`tool ${name} takes ${bytes} bytes in tools/list, over the ${budget} budget; shorten its summary or trim its parameters`,
		),
	...Object.keys(limits?.toolBytes ?? {})
		.filter((name) => !tools.some((tool) => tool.name === name))
		.map(
			(name) =>
				`toolBytes names ${name}, which is no tool in tools/list; remove it or fix its name`,
		),
	...(limits?.toolsBytes != null && bytesOf(tools) > limits.toolsBytes
		? [
				`tools/list takes ${bytesOf(tools)} bytes, over the ${limits.toolsBytes} budget; expose fewer tools or shorten them`,
			]
		: []),
];
