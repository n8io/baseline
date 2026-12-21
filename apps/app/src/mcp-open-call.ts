// Runs one MCP tool: its operation is called in this process as the Actor the MCP token names. The
// client's token is never read here and never sent on. Part of the `mcp` Piece.
import type { Actor } from "@n8io/baseline-authn";
import { type McpTool, mcpBudget, mcpResultCompact } from "@n8io/baseline-mcp";
import { sharedUrlPathCreate } from "@n8io/baseline-shared";
import {
	type McpOpenJson,
	mcpOpenOperationParts,
} from "./mcp-open-operation.ts";

/** Calls the API in process as `actor`; `path` is a path with its query, such as `/api/v1/widgets?limit=2`. */
export type McpOpenApi = (input: {
	actor: Actor;
	init: RequestInit;
	path: string;
}) => Response | Promise<Response>;

/** What a tool call answers: the text to show, and whether the operation failed. */
export type McpOpenCallResult = {
	readonly isError: boolean;
	readonly text: string;
};

/** An argument the tool cannot use; its message is safe to show the client. */
export class McpOpenCallArgumentError extends TypeError {}

const objectOf = (value: unknown): Record<string, unknown> =>
	typeof value === "object" && value !== null ? { ...value } : {};

const noBody = new Set(["DELETE", "GET", "HEAD"]);

const isPrimitive = (value: unknown): value is boolean | number | string =>
	["boolean", "number", "string"].includes(typeof value);

// A path template's `{name}` segments filled from the arguments, each encoded as one segment.
const pathFill = ({
	args,
	template,
}: {
	args: McpOpenJson;
	template: string;
}): string =>
	template
		.split("/")
		.map((segment) => {
			const name = /^\{(.+)\}$/.exec(segment)?.[1];
			if (name === undefined) return segment;
			const value = args[name];
			if (!isPrimitive(value) || String(value) === "") {
				throw new McpOpenCallArgumentError(
					`the argument "${name}" is required`,
				);
			}
			// A dot segment would climb out of the operation's path, to a route that is not a tool.
			if (/^\.{1,2}$/.test(String(value))) {
				throw new McpOpenCallArgumentError(
					`the argument "${name}" must not be "." or ".."`,
				);
			}
			return encodeURIComponent(String(value));
		})
		.join("/");

const queryOf = (entries: readonly [string, unknown][]): URLSearchParams =>
	new URLSearchParams(
		entries.flatMap(([name, value]) =>
			(Array.isArray(value) ? value : [value]).map((item): [string, string] => [
				name,
				isPrimitive(item) ? String(item) : JSON.stringify(item),
			]),
		),
	);

/**
 * Calls `tool`'s operation. Its path arguments fill the path, its query parameters go in the query
 * (and every other argument of a body-less method too), and the rest is the JSON body. Throws a
 * `TypeError` for a missing or dot path argument, which the caller reports as a failed call.
 */
export const mcpOpenCallRun = async ({
	actor,
	api,
	args,
	document,
	resultBytes,
	tool,
}: {
	actor: Actor;
	api: McpOpenApi;
	args: McpOpenJson;
	document: McpOpenJson;
	/** The most bytes of this tool's result text; `mcpBudget.resultBytes` when left out. */
	resultBytes?: number | null;
	tool: McpTool;
}): Promise<McpOpenCallResult> => {
	const { method, path } = tool.operation;
	const parts = mcpOpenOperationParts({ document, method, path });
	const template = path.split("/").flatMap((segment) => {
		const name = /^\{(.+)\}$/.exec(segment)?.[1];
		return name === undefined ? [] : [name];
	});
	// A list answers one small page unless the client asks for more, so a model reads fewer tokens.
	const sized =
		"limit" in objectOf(tool.inputSchema["properties"]) && !("limit" in args)
			? { ...args, limit: mcpBudget.listLimit }
			: args;
	const rest = Object.entries(sized).filter(
		([name]) => !template.includes(name),
	);
	const inQuery = rest.filter(
		([name]) => noBody.has(method) || parts.query.has(name),
	);
	const inBody = rest.filter(
		([name]) => !inQuery.some(([key]) => key === name),
	);
	const hasBody = !noBody.has(method) && parts.bodyMedia !== null;
	const body = parts.bodyWhole ? args["body"] : Object.fromEntries(inBody);
	const response = await api({
		actor,
		init: {
			...(hasBody ? { body: JSON.stringify(body ?? {}) } : {}),
			headers: {
				accept: "application/json",
				...(hasBody
					? { "content-type": parts.bodyMedia ?? "application/json" }
					: {}),
			},
			method,
		},
		path: sharedUrlPathCreate({
			path: pathFill({ args, template: path }),
			query: queryOf(inQuery),
		}),
	});
	return {
		isError: !response.ok,
		text: mcpResultCompact({
			max: resultBytes ?? null,
			// A tool names only what it can do: a get takes no limit or cursor.
			narrow:
				"limit" in objectOf(tool.inputSchema["properties"])
					? null
					: "this tool takes no limit or cursor, so the rest cannot be read through it; a Project raises its cap in mcpResultBytes in src/server.ts",
			text: await response.text(),
		}),
	};
};
