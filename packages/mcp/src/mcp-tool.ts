/** Whether a tool only reads or may change data. A tool is `"read"` unless its operation is opted in. */
export type McpToolAccess = "read" | "write";

/**
 * The JSON Schema (draft 2020-12) of a tool's input, copied from the operation's request body or parameters in
 * `/api/v1/openapi.json`. A plain JSON object, so no schema library shows in the contract.
 */
export type McpToolInputSchema = {
	readonly [key: string]: unknown;
};

/**
 * One tool a client can call. The name is the operation's `operationId`, which is its Use case
 * name, so a tool and the API operation it wraps always share one word. The tool calls that
 * operation as the signed-in Actor and holds no rule of its own.
 */
export type McpTool = {
	readonly access: McpToolAccess;
	readonly description: string;
	readonly inputSchema: McpToolInputSchema;
	readonly name: string;
	/**
	 * The API operation the tool wraps: its upper-case HTTP `method` (`QUERY` for a read with input)
	 * and its `path` template. A path parameter in `inputSchema` fills `{name}` in `path`.
	 */
	readonly operation: {
		readonly method: string;
		readonly path: string;
	};
};
