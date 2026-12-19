import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	integrationMcpRpc,
	integrationMcpTokenCreate,
} from "./integration-mcp.ts";
import {
	type OtlpReceiver,
	type OtlpSpan,
	otlpReceiverEnvCreate,
	otlpReceiverStart,
} from "./otlp-receiver.ts";
import {
	type ProductionServer,
	productionServerBootMs,
	productionServerStart,
} from "./production-server.ts";

const traceId = "4bf92f3577b34da6a3ce929d0e0e4736";
const spanId = "00f067aa0ba902b7";
const serverKind = 2;

let receiver: OtlpReceiver;
let server: ProductionServer;
let spans: OtlpSpan[];

const attribute = (span: OtlpSpan | undefined, key: string) =>
	span?.attributes.find((item) => item.key === key)?.value.stringValue;

beforeAll(async () => {
	receiver = await otlpReceiverStart();
	server = await productionServerStart({
		databaseUrl: "memory://",
		env: otlpReceiverEnvCreate(receiver),
	});
	const token = await integrationMcpTokenCreate({
		scopes: [],
		url: server.url,
	});
	const send = (message: unknown) =>
		integrationMcpRpc({ message, token, url: server.url });
	await send({ id: 1, jsonrpc: "2.0", method: "tools/list" });
	await send({ id: 3, jsonrpc: "2.0", method: "tools/list" });
	await send({
		id: 2,
		jsonrpc: "2.0",
		method: "tools/call",
		params: {
			_meta: { traceparent: `00-${traceId}-${spanId}-01` },
			name: "noSuchTool",
		},
	});
	// SIGTERM ends with telemetryShutdown, which exports the last spans.
	await server.stop();
	spans = receiver.spans();
}, productionServerBootMs);

afterAll(async () => {
	await server?.stop();
	await receiver?.close();
});

describe("MCP spans from the production build", () => {
	it("makes a SERVER span per request, named by the method, inside the HTTP request's trace", () => {
		const lists = spans.filter((span) => span.name === "tools/list");
		expect(lists).toHaveLength(2);
		for (const list of lists) {
			expect(list.kind).toBe(serverKind);
			expect(attribute(list, "mcp.method.name")).toBe("tools/list");
			const http = spans.find((span) => span.spanId === list.parentSpanId);
			expect(http?.name).toBe("POST /mcp");
			expect(http?.traceId).toBe(list.traceId);
		}
	});

	it("keeps the in-process API call's route off the MCP span, on a child span", () => {
		const [first] = spans.filter((span) => span.name === "tools/list");
		const api = spans.find((span) => span.name === "GET /api/v1/openapi.json");
		expect(api?.parentSpanId).toBe(first?.spanId);
	});

	it("continues the trace in params._meta, leaves an unknown tool out of the name, and reports a JSON-RPC error as error.type", () => {
		const call = spans.find((span) => span.name === "tools/call");
		expect(call?.traceId).toBe(traceId);
		expect(call?.parentSpanId).toBe(spanId);
		expect(attribute(call, "gen_ai.tool.name")).toBeUndefined();
		expect(attribute(call, "error.type")).toBe("-32602");
	});
});
