// The OpenTelemetry names an MCP span uses, in one place so a rename in the convention (status:
// Development) is a one-line change. https://opentelemetry.io/docs/specs/semconv/registry/attributes/mcp/

/** The span attribute keys. `gen_ai.*` and `jsonrpc.*` are the conventions MCP's own build on. */
export const mcpTelemetryAttributes = {
	method: "mcp.method.name",
	operationName: "gen_ai.operation.name",
	protocolVersion: "mcp.protocol.version",
	requestId: "jsonrpc.request.id",
	toolName: "gen_ai.tool.name",
} as const;

/** Values the convention names: `execute_tool` is the operation of a tool call. */
export const mcpTelemetryValues = {
	executeTool: "execute_tool",
	toolError: "tool_error",
	toolsCall: "tools/call",
} as const;

/** The methods a span names itself after; any other is `_OTHER`, so a client cannot make span names without bound. */
export const mcpTelemetryMethods: readonly string[] = [
	"initialize",
	"ping",
	"tools/call",
	"tools/list",
];

/** The value for a method or tool the server does not know. */
export const mcpTelemetryOther = "_OTHER";
