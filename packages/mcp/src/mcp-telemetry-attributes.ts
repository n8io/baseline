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
