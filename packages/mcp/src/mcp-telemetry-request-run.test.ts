import { SpanKind, SpanStatusCode, trace } from "@opentelemetry/api";
import { beforeEach, describe, expect, it } from "vitest";
import { mcpTelemetryExporter } from "./mcp-telemetry-exporter.ts";
import { mcpTelemetryRequestRun } from "./mcp-telemetry-request-run.ts";

const spans = mcpTelemetryExporter;

const traceId = "4bf92f3577b34da6a3ce929d0e0e4736";
const spanId = "00f067aa0ba902b7";

const ok = (): null => null;

beforeEach(() => {
	spans.reset();
});

describe("mcpTelemetryRequestRun", () => {
	it("names a tool call `tools/call <tool>` and sets the tool attributes", async () => {
		const answer = await mcpTelemetryRequestRun({
			errorType: ok,
			id: 7,
			method: "tools/call",
			params: { arguments: { secret: "x" }, name: "widgetGet" },
			protocolVersion: "2025-06-18",
			toolNames: ["widgetGet"],
			work: () => "answer",
		});
		const [span] = spans.getFinishedSpans();
		expect(answer).toBe("answer");
		expect(span?.name).toBe("tools/call widgetGet");
		expect(span?.kind).toBe(SpanKind.SERVER);
		expect(span?.attributes).toEqual({
			"gen_ai.operation.name": "execute_tool",
			"gen_ai.tool.name": "widgetGet",
			"jsonrpc.request.id": "7",
			"mcp.method.name": "tools/call",
			"mcp.protocol.version": "2025-06-18",
		});
		expect(span?.status.code).toBe(SpanStatusCode.UNSET);
	});

	it("names a method with no target by itself and leaves out what is absent", async () => {
		await mcpTelemetryRequestRun({
			errorType: ok,
			method: "tools/list",
			params: {},
			toolNames: ["widgetGet"],
			work: () => 1,
		});
		const [span] = spans.getFinishedSpans();
		expect(span?.name).toBe("tools/list");
		expect(span?.attributes).toEqual({ "mcp.method.name": "tools/list" });
	});

	it("does not name a span after a method or tool the server does not have", async () => {
		await mcpTelemetryRequestRun({
			errorType: ok,
			method: "evil/".concat("x".repeat(30)),
			params: {},
			toolNames: [],
			work: () => 1,
		});
		await mcpTelemetryRequestRun({
			errorType: ok,
			method: "tools/call",
			params: { name: "madeUp" },
			toolNames: ["widgetGet"],
			work: () => 1,
		});
		const [other, call] = spans.getFinishedSpans();
		expect(other?.name).toBe("_OTHER");
		expect(other?.attributes["mcp.method.name"]).toBe("_OTHER");
		expect(call?.name).toBe("tools/call");
		expect(call?.attributes["gen_ai.tool.name"]).toBeUndefined();
	});

	it("never takes a name from a method other than tools/call", async () => {
		await mcpTelemetryRequestRun({
			errorType: ok,
			method: "ping",
			params: { name: "widgetGet" },
			toolNames: ["widgetGet"],
			work: () => 1,
		});
		expect(spans.getFinishedSpans()[0]?.name).toBe("ping");
	});

	it("continues the trace in params._meta", async () => {
		await mcpTelemetryRequestRun({
			errorType: ok,
			method: "tools/list",
			params: { _meta: { traceparent: `00-${traceId}-${spanId}-01` } },
			toolNames: ["widgetGet"],
			work: () => 1,
		});
		const [span] = spans.getFinishedSpans();
		expect(span?.spanContext().traceId).toBe(traceId);
		expect(span?.parentSpanContext?.spanId).toBe(spanId);
	});

	it("is a child of the HTTP request's span without _meta", async () => {
		await trace.getTracer("test").startActiveSpan("POST", async (http) => {
			await mcpTelemetryRequestRun({
				errorType: ok,
				method: "ping",
				params: {},
				toolNames: ["widgetGet"],
				work: () => 1,
			});
			http.end();
		});
		const [span, http] = spans.getFinishedSpans();
		expect(span?.parentSpanContext?.spanId).toBe(http?.spanContext().spanId);
	});

	it("sets status Error and error.type for a failure the answer reports", async () => {
		await mcpTelemetryRequestRun({
			errorType: (answer: { isError: boolean }) =>
				answer.isError ? "tool_error" : null,
			method: "tools/call",
			params: { name: "widgetGet" },
			toolNames: ["widgetGet"],
			work: () => ({ isError: true }),
		});
		const [span] = spans.getFinishedSpans();
		expect(span?.status.code).toBe(SpanStatusCode.ERROR);
		expect(span?.attributes["error.type"]).toBe("tool_error");
	});

	it("records a throw as the span's failure and rethrows it", async () => {
		await expect(
			mcpTelemetryRequestRun({
				errorType: ok,
				method: "tools/call",
				params: { name: "widgetGet" },
				toolNames: ["widgetGet"],
				work: () => {
					throw new RangeError("boom");
				},
			}),
		).rejects.toThrow("boom");
		const [span] = spans.getFinishedSpans();
		expect(span?.status.code).toBe(SpanStatusCode.ERROR);
		expect(span?.attributes["error.type"]).toBe("RangeError");
	});

	it("names an initialize request by itself, not _OTHER", async () => {
		await mcpTelemetryRequestRun({
			errorType: ok,
			method: "initialize",
			params: {},
			toolNames: [],
			work: () => 1,
		});
		const [span] = spans.getFinishedSpans();
		expect(span?.name).toBe("initialize");
		expect(span?.attributes["mcp.method.name"]).toBe("initialize");
	});

	it("records a string id and leaves out an id that is neither a string nor a number", async () => {
		for (const id of ["abc", {}, null, true]) {
			await mcpTelemetryRequestRun({
				errorType: ok,
				id,
				method: "ping",
				params: {},
				toolNames: [],
				work: () => 1,
			});
		}
		expect(
			spans
				.getFinishedSpans()
				.map((span) => span.attributes["jsonrpc.request.id"]),
		).toEqual(["abc", undefined, undefined, undefined]);
	});

	it("ignores a _meta that is not an object", async () => {
		for (const meta of [null, [], "x", 3]) {
			await mcpTelemetryRequestRun({
				errorType: ok,
				method: "ping",
				params: { _meta: meta },
				toolNames: [],
				work: () => 1,
			});
		}
		expect(
			spans.getFinishedSpans().map((span) => span.parentSpanContext),
		).toEqual([undefined, undefined, undefined, undefined]);
	});

	it("does not name a span after a tool that is not a string", async () => {
		await mcpTelemetryRequestRun({
			errorType: ok,
			method: "tools/call",
			params: { name: 5 },
			toolNames: ["5"],
			work: () => 1,
		});
		expect(spans.getFinishedSpans()[0]?.name).toBe("tools/call");
	});
});
