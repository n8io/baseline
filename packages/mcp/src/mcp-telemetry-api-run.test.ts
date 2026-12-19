import { context, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import {
	InMemorySpanExporter,
	SimpleSpanProcessor,
	TracerProvider,
} from "@opentelemetry/sdk-trace";
import { expect, it } from "vitest";
import { mcpTelemetryApiRun } from "./mcp-telemetry-api-run.ts";

const spans = new InMemorySpanExporter();
context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
trace.setGlobalTracerProvider(
	new TracerProvider({
		spanProcessors: [new SimpleSpanProcessor({ exporter: spans })],
	}),
);

it("renaming the active span inside the call leaves the request's span alone", async () => {
	await trace.getTracer("test").startActiveSpan("tools/list", async (mcp) => {
		await mcpTelemetryApiRun({
			method: "GET",
			work: () => trace.getActiveSpan()?.updateName("GET /api/v1/foos"),
		});
		mcp.end();
	});
	const [api, mcp] = spans.getFinishedSpans();
	expect(api?.name).toBe("GET /api/v1/foos");
	expect(api?.parentSpanContext?.spanId).toBe(mcp?.spanContext().spanId);
	expect(mcp?.name).toBe("tools/list");
});
