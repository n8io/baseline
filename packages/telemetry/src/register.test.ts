import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { fileURLToPath } from "node:url";
import protobuf from "protobufjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

type OtlpSpan = {
	attributes: { key: string; value: { stringValue?: string } }[];
	kind: number;
	name: string;
};

type OtlpTraces = {
	resourceSpans: { scopeSpans: { spans: OtlpSpan[] }[] }[];
};

const packageRoot = fileURLToPath(new URL("..", import.meta.url));
const spanKindServer = 2;
const spanKindClient = 3;

// The OTLP span fields the tests read; decoding skips every other field.
const tracesData = protobuf
	.parse(`
syntax = "proto3";
message AnyValue { string string_value = 1; }
message KeyValue { string key = 1; AnyValue value = 2; }
message Span { string name = 5; int32 kind = 6; repeated KeyValue attributes = 9; }
message ScopeSpans { repeated Span spans = 2; }
message ResourceSpans { repeated ScopeSpans scope_spans = 2; }
message TracesData { repeated ResourceSpans resource_spans = 1; }
`)
	.root.lookupType("TracesData");

// A small OTLP/HTTP protobuf receiver that keeps every span and log body it is sent.
const receiverStart = async (): Promise<{
	logs: string[];
	server: Server;
	spans: OtlpSpan[];
}> => {
	const logs: string[] = [];
	const spans: OtlpSpan[] = [];
	const server = createServer(async (request, response) => {
		const chunks: Buffer[] = [];
		for await (const chunk of request) {
			chunks.push(chunk);
		}
		const body = Buffer.concat(chunks);
		if (request.url === "/v1/logs") {
			// Protobuf keeps strings as raw bytes.
			logs.push(body.toString("latin1"));
		}
		if (request.url === "/v1/traces") {
			const traces = tracesData.toObject(tracesData.decode(body), {
				arrays: true,
			}) as OtlpTraces;
			for (const resource of traces.resourceSpans) {
				for (const scope of resource.scopeSpans) {
					spans.push(...scope.spans);
				}
			}
		}
		response.writeHead(200, { "content-type": "application/x-protobuf" }).end();
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	return { logs, server, spans };
};

type FixtureRun = {
	code: number | null;
	lingerMillis: number;
	stderr: string;
	stdout: string;
};

const children = new Set<ReturnType<typeof spawn>>();
const servers: Server[] = [];
const sockets = new Set<Socket>();

// Starts a fixture with the preload and resolves once it prints "ready" (its imports are loaded and
// it waits on stdin), with `go`, which lets it run and resolves with what it printed and exited
// with. A cold Node with the preload and the SDK takes about 0.5 s alone and 2 to 5 s on a busy CI
// runner, so each test starts its fixture in a beforeAll and times only the fixture's own work.
const fixtureStart = (
	env: Record<string, string>,
	{
		bare = false,
		fixture = "src/telemetry-test-fixtures/server.ts",
	}: { bare?: boolean; fixture?: string } = {},
): Promise<{ go: () => Promise<FixtureRun> }> =>
	new Promise((resolve, reject) => {
		const child = spawn(
			process.execPath,
			["--import", "./src/telemetry-test-fixtures/preload.ts", fixture],
			{
				cwd: packageRoot,
				env: bare
					? { PATH: process.env["PATH"] ?? "", ...env }
					: {
							OTEL_BSP_SCHEDULE_DELAY: "50",
							OTEL_LOGS_EXPORTER: "none",
							OTEL_METRICS_EXPORTER: "none",
							OTEL_SERVICE_NAME: "register-test",
							PATH: process.env["PATH"] ?? "",
							...env,
						},
			},
		);
		children.add(child);
		let stderr = "";
		let stdout = "";
		let lastOutputAt = performance.now();
		let ready = false;
		const closed = new Promise<FixtureRun>((done) => {
			child.on("close", (code) => {
				children.delete(child);
				done({
					code,
					lingerMillis: performance.now() - lastOutputAt,
					stderr,
					stdout,
				});
			});
		});
		child.stdout.on("data", (chunk: Buffer) => {
			stdout += chunk.toString();
			lastOutputAt = performance.now();
			if (!ready && stdout.startsWith("ready\n")) {
				ready = true;
				resolve({
					go: () => {
						child.stdin.end("go\n");
						return closed;
					},
				});
			}
		});
		child.stderr.on("data", (chunk: Buffer) => {
			stderr += chunk.toString();
		});
		void closed.then(({ stderr: printed }) =>
			reject(new Error(`The fixture exited before it was ready: ${printed}`)),
		);
	});

// Runs `setup` in a beforeAll of the calling describe and returns a getter for what it resolved to.
const beforeAllValue = <T>(setup: () => Promise<T>): (() => T) => {
	let value: T | undefined;
	beforeAll(async () => {
		value = await setup();
	});
	return () => value as T;
};

// Keeps a server (listening on a free port if it is not yet) until the file ends.
const serverListen = async (server: Server): Promise<number> => {
	servers.push(server);
	server.on("connection", (socket) => sockets.add(socket));
	if (!server.listening) {
		await new Promise<void>((resolve) =>
			server.listen(0, "127.0.0.1", resolve),
		);
	}
	return (server.address() as AddressInfo).port;
};

afterAll(async () => {
	for (const child of children) {
		child.kill();
	}
	for (const socket of sockets) {
		socket.destroy();
	}
	await Promise.all(
		servers.map((server) => new Promise((resolve) => server.close(resolve))),
	);
});

const attribute = (span: OtlpSpan, key: string): string | undefined =>
	span.attributes.find((item) => item.key === key)?.value.stringValue;

describe("@n8io/baseline-telemetry/register", () => {
	describe("with a collector", () => {
		const setup = beforeAllValue(async () => {
			const started = await receiverStart();
			const port = await serverListen(started.server);
			const fixture = await fixtureStart({
				OTEL_EXPORTER_OTLP_ENDPOINT: Object.assign(
					new URL("http://127.0.0.1"),
					{ port: String(port) },
				).origin,
			});
			return { fixture, spans: started.spans };
		});

		it("exports http server spans from a native TS process", async () => {
			const { fixture, spans } = setup();
			const { code, stderr } = await fixture.go();
			expect(code).toBe(0);
			expect(stderr).not.toContain("Telemetry:");
			const servers = spans.filter((span) => span.kind === spanKindServer);
			expect(servers.map((span) => attribute(span, "url.path"))).toEqual([
				"/foos",
			]);
			expect(attribute(servers[0] as OtlpSpan, "url.query")).toBe(
				"name=REDACTED",
			);
			const clients = spans.filter((span) => span.kind === spanKindClient);
			expect(clients.map((span) => attribute(span, "url.full"))).toContainEqual(
				expect.stringMatching(
					/^http:\/\/127\.0\.0\.1:\d+\/foos\?name=REDACTED$/,
				),
			);
			expect(JSON.stringify(spans)).not.toContain("canary");
		});
	});

	describe("with Redis", () => {
		const setup = beforeAllValue(async () => {
			const started = await receiverStart();
			const port = await serverListen(started.server);
			const fixture = await fixtureStart(
				{
					OTEL_EXPORTER_OTLP_ENDPOINT: Object.assign(
						new URL("http://127.0.0.1"),
						{ port: String(port) },
					).origin,
				},
				{ fixture: "src/telemetry-test-fixtures/redis.ts" },
			);
			return { fixture, spans: started.spans };
		});

		it("makes a Redis span for a command inside a span, and none outside one", async () => {
			const { fixture, spans } = setup();
			const { code } = await fixture.go();
			expect(code).toBe(0);
			// redis-connect is the one span the instrumentation makes with no parent.
			const commands = spans.filter(
				(span) =>
					span.name.startsWith("redis-") && span.name !== "redis-connect",
			);
			expect(commands.map((span) => attribute(span, "db.query.text"))).toEqual([
				"GET inside",
			]);
		});
	});

	describe("with a logger", () => {
		const setup = beforeAllValue(async () => {
			const started = await receiverStart();
			const port = await serverListen(started.server);
			const fixture = await fixtureStart(
				{
					OTEL_BLRP_SCHEDULE_DELAY: "50",
					OTEL_EXPORTER_OTLP_ENDPOINT: Object.assign(
						new URL("http://127.0.0.1"),
						{ port: String(port) },
					).origin,
					OTEL_LOGS_EXPORTER: "otlp",
					OTEL_TRACES_EXPORTER: "none",
				},
				{ fixture: "src/telemetry-test-fixtures/logger.ts" },
			);
			return { fixture, logs: started.logs };
		});

		it("exports records from a logger the app creates after the preload", async () => {
			const { fixture, logs } = setup();
			const { code } = await fixture.go();
			expect(code).toBe(0);
			expect(logs.join("\n")).toContain("fixture record");
		});
	});

	describe("with another protocol set", () => {
		const setup = beforeAllValue(async () => {
			const started = await receiverStart();
			const port = await serverListen(started.server);
			const fixture = await fixtureStart({
				OTEL_EXPORTER_OTLP_ENDPOINT: Object.assign(
					new URL("http://127.0.0.1"),
					{ port: String(port) },
				).origin,
				OTEL_EXPORTER_OTLP_PROTOCOL: "grpc",
				OTEL_EXPORTER_OTLP_TRACES_PROTOCOL: "http/json",
			});
			return { fixture, spans: started.spans };
		});

		it("warns once and still exports http/protobuf when another protocol is set", async () => {
			const { fixture, spans } = setup();
			const { code, stderr } = await fixture.go();
			expect(code).toBe(0);
			expect(stderr.match(/http\/protobuf only/g)).toHaveLength(1);
			expect(stderr).toContain(
				"OTEL_EXPORTER_OTLP_PROTOCOL, OTEL_EXPORTER_OTLP_TRACES_PROTOCOL ignored",
			);
			expect(spans.length).toBeGreaterThan(0);
		});
	});

	describe("with no collector", () => {
		const fixture = beforeAllValue(() =>
			fixtureStart({ OTEL_EXPORTER_OTLP_ENDPOINT: "http://127.0.0.1:9" }),
		);

		it("warns once, and nothing else, when no collector runs", async () => {
			const { code, stderr } = await fixture().go();
			expect(code).toBe(0);
			// Only Node's own experimental warnings may print; no deprecation (DEP0205
			// was module.register(), which the preload no longer uses).
			const lines = stderr
				.split("\n")
				.filter(
					(line) =>
						line !== "" &&
						!/ExperimentalWarning|^--import|--trace-warnings/.test(line),
				);
			expect(lines).toEqual([
				expect.stringMatching(/Warning: Telemetry: the final export to/),
			]);
		});
	});

	describe("with no OTLP endpoint", () => {
		const fixture = beforeAllValue(() =>
			fixtureStart(
				{},
				{ bare: true, fixture: "src/telemetry-test-fixtures/shutdown-time.ts" },
			),
		);

		it("exports nothing, and shuts down at once, when no OTLP endpoint is set", async () => {
			const { code, stdout } = await fixture().go();
			// The logger may write its record after the fixture prints the time.
			const [elapsed] = stdout.split("\n").filter((line) => /^\d+$/.test(line));
			expect(code).toBe(0);
			expect(elapsed).toBeDefined();
			expect(Number(elapsed)).toBeLessThan(500);
		});
	});

	describe("with an unreachable collector", () => {
		const setup = beforeAllValue(async () => {
			// A collector that resets every connection, which the exporter fails the same way as a
			// refused one. It keeps the port bound until the file ends: a closed port could be taken
			// at once by another process's server, and the export would succeed there.
			const closed = createServer();
			closed.on("connection", (socket) => socket.resetAndDestroy());
			const port = await serverListen(closed);
			const endpoint = Object.assign(new URL("http://127.0.0.1"), {
				port: String(port),
			}).origin;
			const fixture = await fixtureStart(
				{ OTEL_EXPORTER_OTLP_ENDPOINT: endpoint, OTEL_LOGS_EXPORTER: "otlp" },
				{ fixture: "src/telemetry-test-fixtures/shutdown-time.ts" },
			);
			return { endpoint, fixture };
		});

		it("shuts down within the limit and warns once when the collector is unreachable", async () => {
			const { endpoint, fixture } = setup();
			const { code, lingerMillis, stderr, stdout } = await fixture.go();
			const [elapsed] = stdout.split("\n").filter((line) => /^\d+$/.test(line));
			expect(code).toBe(0);
			expect(Number(elapsed)).toBeLessThan(1_500);
			// The script exits with it: no retry timer outlives the shutdown (they hold it about 8 s).
			expect(lingerMillis).toBeLessThan(3_000);
			expect(stderr.match(/Telemetry: the final export to/g)).toHaveLength(1);
			expect(stderr).toContain(endpoint);
		});
	});

	describe("with a collector that never answers", () => {
		const fixture = beforeAllValue(async () => {
			const port = await serverListen(createServer(() => undefined));
			return fixtureStart(
				{
					OTEL_EXPORTER_OTLP_ENDPOINT: Object.assign(
						new URL("http://127.0.0.1"),
						{ port: String(port) },
					).origin,
					OTEL_LOGS_EXPORTER: "otlp",
				},
				{ fixture: "src/telemetry-test-fixtures/shutdown-time.ts" },
			);
		});

		it("resolves after one exporter timeout when a collector accepts the export and never answers", async () => {
			const { stdout, stderr } = await fixture().go();
			const [elapsed] = stdout.split("\n").filter((line) => /^\d+$/.test(line));
			expect(elapsed).toBeDefined();
			expect(Number(elapsed)).toBeGreaterThanOrEqual(900);
			expect(Number(elapsed)).toBeLessThan(1_500);
			expect(stderr).toContain("Telemetry: the final export to");
		});
	});

	describe("with credentials in the endpoint", () => {
		const fixture = beforeAllValue(() =>
			fixtureStart(
				{
					OTEL_EXPORTER_OTLP_ENDPOINT: "http://user:secret@127.0.0.1:9",
					OTEL_LOGS_EXPORTER: "otlp",
				},
				{ fixture: "src/telemetry-test-fixtures/shutdown-time.ts" },
			),
		);

		it("names no credentials from the endpoint in the warning", async () => {
			const { stderr } = await fixture().go();
			expect(stderr).toContain("http://127.0.0.1:9");
			expect(stderr).not.toContain("secret");
		});
	});
});
