import { telemetrySpanRun } from "@n8io/baseline-telemetry/span";

/**
 * Runs `work`, a call the MCP makes into the API in its own process, in a child span of the MCP
 * request's. A router names the active span after the route that answered, so without this span the
 * route would rename the MCP request's span. Named by `method` until the router names it by route.
 */
export const mcpTelemetryApiRun = <T>({
	method,
	work,
}: {
	method: string;
	work: () => Promise<T> | T;
}): Promise<T> => telemetrySpanRun(method, work);
