import { SpanKind, SpanStatusCode, trace } from "@opentelemetry/api";
import { beforeEach, describe, expect, it } from "vitest";
import { telemetrySpanFailedSet } from "./telemetry-span.ts";
import { telemetrySpanServerRun } from "./telemetry-span-server.ts";
import { telemetryTestSpans } from "./telemetry-test-providers.ts";

const traceId = "4bf92f3577b34da6a3ce929d0e0e4736";
const spanId = "00f067aa0ba902b7";

beforeEach(() => {
	telemetryTestSpans.reset();
});

describe("telemetrySpanServerRun", () => {
	it("runs the work in a SERVER span with the attributes and returns the result", async () => {
		const result = await telemetrySpanServerRun({
			attributes: { "mcp.method.name": "tools/list" },
			name: "tools/list",
			work: () => 7,
		});
		const [span] = telemetryTestSpans.getFinishedSpans();
		expect(result).toBe(7);
		expect(span?.name).toBe("tools/list");
		expect(span?.kind).toBe(SpanKind.SERVER);
		expect(span?.attributes).toEqual({ "mcp.method.name": "tools/list" });
	});

	it("is the child of the carrier's traceparent", async () => {
		await telemetrySpanServerRun({
			attributes: {},
			carrier: {
				traceparent: `00-${traceId}-${spanId}-01`,
				tracestate: "vendor=1",
			},
			name: "ping",
			work: () => undefined,
		});
		const [span] = telemetryTestSpans.getFinishedSpans();
		expect(span?.spanContext().traceId).toBe(traceId);
		expect(span?.parentSpanContext?.spanId).toBe(spanId);
	});

	it("is the child of the active span when the carrier has no traceparent", async () => {
		await trace.getTracer("test").startActiveSpan("http", async (http) => {
			await telemetrySpanServerRun({
				attributes: {},
				carrier: { progressToken: 3, traceparent: 5 },
				name: "ping",
				work: () => undefined,
			});
			http.end();
		});
		const [span, http] = telemetryTestSpans.getFinishedSpans();
		expect(span?.parentSpanContext?.spanId).toBe(http?.spanContext().spanId);
	});

	it("sets status Error and error.type on a throw and rethrows it", async () => {
		await expect(
			telemetrySpanServerRun({
				attributes: {},
				name: "tools/call x",
				work: () => {
					throw new TypeError("bad");
				},
			}),
		).rejects.toThrow("bad");
		const [span] = telemetryTestSpans.getFinishedSpans();
		expect(span?.status.code).toBe(SpanStatusCode.ERROR);
		expect(span?.attributes["error.type"]).toBe("TypeError");
	});
});

describe("telemetrySpanFailedSet", () => {
	it("marks the active span failed with the type", async () => {
		await telemetrySpanServerRun({
			attributes: {},
			name: "tools/call x",
			work: () => telemetrySpanFailedSet("tool_error"),
		});
		const [span] = telemetryTestSpans.getFinishedSpans();
		expect(span?.status.code).toBe(SpanStatusCode.ERROR);
		expect(span?.attributes["error.type"]).toBe("tool_error");
	});

	it("does nothing without an active span", () => {
		expect(() => telemetrySpanFailedSet("tool_error")).not.toThrow();
	});
});
