import { createServer, type Server } from "node:http";
import { createRequire } from "node:module";
import { type AddressInfo, createServer as createNetServer } from "node:net";
import { context, logs, metrics, propagation, trace } from "@opentelemetry/api";
import protobuf from "protobufjs";
import { afterEach, describe, expect, it } from "vitest";
import { telemetryShutdown, telemetryStart } from "./telemetry.ts";

// Its own file, so the SDK starts here for the first or second time in this worker. Every
// telemetryStart adds require and import hooks that its shutdown never takes off (OpenTelemetry's
// disable() unpatches, but leaves the hooks), and every later require runs through all of them.
// After telemetry.test.ts's 80 starts, requiring redis's 650 modules took 0.5 to 1 s on an idle
// machine and up to 7 s on a busy CI runner; in a fresh worker it takes about 0.1 s.
// In this process, not only in register.test.ts's fixtures, so Stryker sees the instrumentation
// options: each client is required after telemetryStart, so the instrumentations patch it.

type OtlpSpan = {
	attributes: { key: string; value: { stringValue?: string } }[];
	name: string;
};

type PgClient = {
	connect(): Promise<void>;
	query(text: string, values: unknown[]): Promise<unknown>;
};

const tracesData = protobuf
	.parse(`
syntax = "proto3";
message AnyValue { string string_value = 1; }
message KeyValue { string key = 1; AnyValue value = 2; }
message Span { string name = 5; repeated KeyValue attributes = 9; }
message ScopeSpans { repeated Span spans = 2; }
message ResourceSpans { repeated ScopeSpans scope_spans = 2; }
message TracesData { repeated ResourceSpans resource_spans = 1; }
`)
	.root.lookupType("TracesData");

// Instrumentations patch a module as it is required; an ESM import here would load it unpatched.
const require = createRequire(import.meta.url);

const servers: (Server | ReturnType<typeof createNetServer>)[] = [];

const listen = async <T extends Server | ReturnType<typeof createNetServer>>(
	server: T,
): Promise<number> => {
	servers.push(server);
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	return (server.address() as AddressInfo).port;
};

// An OTLP/HTTP protobuf receiver that keeps every span it is sent.
const collectorStart = async (): Promise<{
	spans: OtlpSpan[];
	url: string;
}> => {
	const spans: OtlpSpan[] = [];
	const server = createServer(async (request, response) => {
		const chunks: Buffer[] = [];
		for await (const chunk of request) {
			chunks.push(chunk);
		}
		if (request.url === "/v1/traces") {
			const decoded = tracesData.toObject(
				tracesData.decode(Buffer.concat(chunks)),
				{ arrays: true },
			) as { resourceSpans: { scopeSpans: { spans: OtlpSpan[] }[] }[] };
			for (const resource of decoded.resourceSpans) {
				for (const scope of resource.scopeSpans) {
					spans.push(...scope.spans);
				}
			}
		}
		response.writeHead(200, { "content-type": "application/x-protobuf" }).end();
	});
	const port = await listen(server);
	return {
		spans,
		url: Object.assign(new URL("http://127.0.0.1"), { port: String(port) })
			.origin,
	};
};

// A port that resets every connection. It stays bound until the test ends, so no other process's
// server can take it.
const closedUrl = async (): Promise<string> => {
	const server = createServer(() => undefined);
	server.on("connection", (socket) => socket.resetAndDestroy());
	const port = await listen(server);
	return Object.assign(new URL("http://127.0.0.1"), { port: String(port) })
		.origin;
};

// Starts telemetry with only traces exported to a collector, runs `work`, shuts down, and returns
// the spans it was sent.
const spansRun = async (work: () => Promise<void>): Promise<OtlpSpan[]> => {
	const collector = await collectorStart();
	process.env["OTEL_EXPORTER_OTLP_ENDPOINT"] = collector.url;
	process.env["OTEL_LOGS_EXPORTER"] = "none";
	process.env["OTEL_METRICS_EXPORTER"] = "none";
	telemetryStart();
	await work();
	await telemetryShutdown();
	return collector.spans;
};

const attribute = (span: OtlpSpan, key: string): string | undefined =>
	span.attributes.find((item) => item.key === key)?.value.stringValue;

const envNames = [
	"OTEL_EXPORTER_OTLP_ENDPOINT",
	"OTEL_LOGS_EXPORTER",
	"OTEL_METRICS_EXPORTER",
] as const;
const envSaved = envNames.map((name) => [name, process.env[name]] as const);

const afterEachRun = async (): Promise<void> => {
	await telemetryShutdown();
	trace.disable();
	metrics.disable();
	logs.disable();
	context.disable();
	propagation.disable();
	for (const [name, value] of envSaved) {
		if (value === undefined) {
			delete process.env[name];
		} else {
			process.env[name] = value;
		}
	}
	await Promise.all(
		servers.splice(0).map(
			(server) =>
				new Promise((resolve) => {
					server.close(resolve);
				}),
		),
	);
};

afterEach(afterEachRun);

// Redis runs while the file is collected, where no test timeout applies: requiring its 650 modules
// takes seconds on a busy machine.
const redisSpans = await spansRun(async () => {
	const { createClient } = require("redis") as typeof import("redis");
	// Answers every command with OK: one reply per RESP array a chunk holds.
	const port = await listen(
		createNetServer((socket) => {
			socket.on("data", (chunk) => {
				const commands = chunk.toString().match(/^\*\d+\r$/gm) ?? [];
				socket.write("+OK\r\n".repeat(commands.length));
			});
		}),
	);
	const client = createClient({
		url: Object.assign(new URL("redis://127.0.0.1"), { port: String(port) })
			.href,
	});
	try {
		await client.connect();
		await client.get("outside");
		await trace.getTracer("test").startActiveSpan("inside", async (span) => {
			await client.get("inside");
			span.end();
		});
	} finally {
		client.destroy();
	}
});
await afterEachRun();

describe("telemetryStart's database instrumentations", () => {
	it("makes a Redis span for a command inside a span, and none outside one", () => {
		// redis-connect is the one span the instrumentation makes with no parent.
		const commands = redisSpans.filter(
			(span) => span.name.startsWith("redis-") && span.name !== "redis-connect",
		);
		expect(commands.map((span) => attribute(span, "db.query.text"))).toEqual([
			"GET inside",
		]);
	});

	it("makes a pg span for a query inside a span, none outside one, and exports no query values", async () => {
		const closed = await closedUrl();
		const spans = await spansRun(async () => {
			const { Client } = require("pg") as {
				Client: new (options: { connectionString: string }) => PgClient;
			};
			// Nothing listens. A query sent while its client connects fails with the connection,
			// and its span still ends.
			const queryFailed = (text: string): Promise<unknown> => {
				const client = new Client({
					connectionString: `${closed.replace("http", "postgres")}/foos`,
				});
				const connected = client.connect().catch(() => undefined);
				return Promise.all([
					connected,
					client.query(text, ["canary"]).catch(() => undefined),
				]);
			};
			await queryFailed("SELECT $1 AS outside");
			await trace.getTracer("test").startActiveSpan("inside", async (span) => {
				await queryFailed("SELECT $1 AS inside");
				span.end();
			});
		});
		const queries = spans.filter(
			(span) => attribute(span, "db.query.text") !== undefined,
		);
		expect(queries.map((span) => attribute(span, "db.query.text"))).toEqual([
			"SELECT $1 AS inside",
		]);
		expect(JSON.stringify(spans)).not.toContain("canary");
	});
});
