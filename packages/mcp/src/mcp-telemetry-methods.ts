/** The methods a span names itself after; any other is `_OTHER`, so a client cannot make span names without bound. */
export const mcpTelemetryMethods: readonly string[] = [
	"initialize",
	"ping",
	"tools/call",
	"tools/list",
];

/** The value for a method or tool the server does not know. */
export const mcpTelemetryMethodsOther = "_OTHER";
