import { Console } from "node:console";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { PassThrough } from "node:stream";
import { telemetryShutdown } from "@n8io/baseline-telemetry";
import { telemetrySpanRun } from "@n8io/baseline-telemetry/span";
import { expect, it } from "vitest";
import { sdkFetchCreate } from "./sdk-fetch.ts";

// The SDK has no trace code: telemetry's fetch instrumentation adds the header. This proves it
// does for a call made through sdkFetch inside a span. It runs in this process and imports the
// preload (@n8io/baseline-telemetry/register) itself: the fetch instrumentation listens on
// undici's diagnostics channels, so it needs no loader hook that only a preload could add. A child process
// here only added a cold Node boot with the telemetry SDK, seconds on a busy CI runner.
it("sends traceparent when telemetry is started and a span is active", async () => {
	const headers: (string | undefined)[] = [];
	const server = createServer((request, response) => {
		headers.push(request.headers["traceparent"] as string | undefined);
		response.writeHead(204).end();
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const { port } = server.address() as AddressInfo;
	const env = {
		OTEL_LOGS_EXPORTER: "none",
		OTEL_METRICS_EXPORTER: "none",
		// With no trace exporter telemetry starts no tracer, so nothing is traced.
		OTEL_TRACES_EXPORTER: "console",
	};
	const envBefore = Object.keys(env).map(
		(name) => [name, process.env[name]] as const,
	);
	Object.assign(process.env, env);
	// The console span exporter prints each span; this keeps them out of the test's output.
	const consoleOriginal = globalThis.console;
	globalThis.console = new Console(new PassThrough().resume());
	try {
		// The preload itself, imported once this file has set its env.
		await import("@n8io/baseline-telemetry/register");
		const { sdkFetch } = sdkFetchCreate({
			defaults: { environment: "test" },
			environments: {
				test: Object.assign(new URL("http://127.0.0.1"), { port: String(port) })
					.origin,
			},
		});
		await telemetrySpanRun("caller", () =>
			sdkFetch("/api/v1/foos", { method: "GET" }),
		);
		await telemetryShutdown();
	} finally {
		globalThis.console = consoleOriginal;
		for (const [name, value] of envBefore) {
			if (value === undefined) delete process.env[name];
			else process.env[name] = value;
		}
		await new Promise((resolve) => server.close(resolve));
	}

	expect(headers).toHaveLength(1);
	expect(headers[0]).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-0[01]$/);
});
