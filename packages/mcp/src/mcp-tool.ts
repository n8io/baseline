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
 * The MCP spec's `ToolAnnotations`, filled in from the operation's HTTP method: a read has
 * `readOnlyHint` true; a write has it false, `destructiveHint` true only for `DELETE`, and
 * `idempotentHint` true for `PUT` and `DELETE`. `openWorldHint` is always false: a tool only
 * calls the API it came from. There is no `title`: it would repeat the description a client already reads.
 */
export type McpToolAnnotations = {
	readonly destructiveHint?: boolean;
	readonly idempotentHint?: boolean;
	readonly openWorldHint: false;
	readonly readOnlyHint: boolean;
};

/**
 * One tool a client can call. The name is the operation's `operationId`, which is its Use case
 * name, so a tool and the API operation it wraps always share one word. The tool calls that
 * operation as the signed-in Actor and holds no rule of its own.
 */
export type McpTool = {
	readonly access: McpToolAccess;
	/** Hints a client may show or use, never trusts (MCP `ToolAnnotations`). */
	readonly annotations: McpToolAnnotations;
	readonly description: string;
	readonly inputSchema: McpToolInputSchema;
	/** 1 to 128 characters of `A-Z a-z 0-9 _ - .`, as the MCP spec says a tool name should be. */
	readonly name: string;
	/**
	 * The API operation the tool wraps: its upper-case HTTP `method` (`QUERY` for a read with input)
	 * and its `path` template. A path parameter in `inputSchema` fills `{name}` in `path`; the names
	 * in `query` go in the query string, and for a method that sends a body the rest of the arguments
	 * go in it. A `get`, `head`, `options` or `delete` tool has no body input, so its arguments all
	 * go in the query string.
	 */
	readonly operation: {
		/** The body's media type, such as `application/json`; `null` when the tool sends no body (no body method, or a body that is not JSON). */
		readonly bodyMedia: string | null;
		/** True when the body is not an object of named fields, so the tool takes it whole as `body`. */
		readonly bodyWhole: boolean;
		readonly method: string;
		readonly path: string;
		/** The names of the operation's query parameters. */
		readonly query: readonly string[];
	};
};
