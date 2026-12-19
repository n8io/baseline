import { telemetrySpanFailedSet } from "@n8io/baseline-telemetry/span";
import { telemetrySpanServerRun } from "@n8io/baseline-telemetry/span-server";
import { mcpTelemetryAttributes } from "./mcp-telemetry-attributes.ts";
import {
	mcpTelemetryMethods,
	mcpTelemetryMethodsOther,
} from "./mcp-telemetry-methods.ts";
import { mcpTelemetryValues } from "./mcp-telemetry-values.ts";

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Runs `work`, the answer to one MCP request, in a SERVER span named `{method} {target}`: the
 * target is the tool's name for `tools/call`, and a method with none is named by itself, and a method or tool the server does not know is `_OTHER` or left out, so a name
 * never holds an id or an argument. The span continues the trace in `params._meta` (`traceparent`,
 * `tracestate`) when the client sent one, else the HTTP request's. `errorType` reads the answer for
 * the `error.type` of a failure the answer reports, `null` when it succeeded; a throw is recorded as
 * the span's failure and rethrown.
 */
export const mcpTelemetryRequestRun = <T>({
	errorType,
	id,
	method,
	params,
	protocolVersion,
	toolNames,
	work,
}: {
	errorType: (answer: T) => string | null;
	id?: unknown;
	method: string;
	params: Readonly<Record<string, unknown>>;
	protocolVersion?: string | null;
	/** The tools the server has; a `tools/call` for another is not named after the client's text. */
	toolNames: readonly string[];
	work: () => Promise<T> | T;
}): Promise<T> => {
	const known = mcpTelemetryMethods.includes(method)
		? method
		: mcpTelemetryMethodsOther;
	const asked = params["name"];
	const toolName =
		known === mcpTelemetryValues.toolsCall &&
		typeof asked === "string" &&
		toolNames.includes(asked)
			? asked
			: null;
	const meta = params["_meta"];
	return telemetrySpanServerRun({
		attributes: {
			[mcpTelemetryAttributes.method]: known,
			...(toolName === null
				? {}
				: {
						[mcpTelemetryAttributes.operationName]:
							mcpTelemetryValues.executeTool,
						[mcpTelemetryAttributes.toolName]: toolName,
					}),
			...(protocolVersion
				? { [mcpTelemetryAttributes.protocolVersion]: protocolVersion }
				: {}),
			...(typeof id === "string" || typeof id === "number"
				? { [mcpTelemetryAttributes.requestId]: String(id) }
				: {}),
		},
		carrier: isObject(meta) ? meta : null,
		name: toolName === null ? known : `${known} ${toolName}`,
		work: async () => {
			const answer = await work();
			const type = errorType(answer);
			if (type !== null) telemetrySpanFailedSet(type);
			return answer;
		},
	});
};
