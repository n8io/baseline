import { Console } from "node:console";
import { PassThrough } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";
import { logs, trace } from "@opentelemetry/api";
import { describe, expect, it } from "vitest";
import { telemetryShutdown, telemetryStart } from "./telemetry.ts";

// Its own file, so the SDK starts here for the first time in this worker: the resource's async
// attributes are still pending when the span or log ends, which is when a short script ends too.
// Before telemetryShutdown flushed the console processors, both came out after it resolved, or never.
const consoleRun = async ({
	afterShutdown = () => undefined,
	emit,
	env,
}: {
	// Runs after telemetryShutdown and before the globals are disabled, while the SDK's own
	// tracer and logger are still the ones the API hands out.
	afterShutdown?: () => void;
	emit: () => void;
	env: Record<string, string>;
}): Promise<string> => {
	const saved = { ...process.env };
	Object.assign(process.env, env);
	const sink = new PassThrough();
	let output = "";
	sink.on("data", (chunk: Buffer) => {
		output += chunk.toString();
	});
	const consoleOriginal = globalThis.console;
	globalThis.console = new Console(sink);
	try {
		telemetryStart();
		emit();
		await telemetryShutdown();
		afterShutdown();
		await sleep(0);
		return output;
	} finally {
		globalThis.console = consoleOriginal;
		for (const name of Object.keys(env)) {
			if (saved[name] === undefined) {
				delete process.env[name];
			} else {
				process.env[name] = saved[name];
			}
		}
		trace.disable();
		logs.disable();
	}
};

describe("telemetryShutdown with console exporters", () => {
	it("prints a span that ended just before shutdown, on the SDK's first start", async () => {
		const output = await consoleRun({
			emit: () => trace.getTracer("test").startSpan("first-span").end(),
			env: {
				OTEL_LOGS_EXPORTER: "none",
				OTEL_METRICS_EXPORTER: "none",
				OTEL_TRACES_EXPORTER: "console",
			},
		});
		expect(output).toContain("first-span");
	});

	it("prints a log that was emitted just before shutdown", async () => {
		const output = await consoleRun({
			emit: () => logs.getLogger("test").emit({ body: "first-log" }),
			env: {
				OTEL_LOGS_EXPORTER: "console",
				OTEL_METRICS_EXPORTER: "none",
				OTEL_TRACES_EXPORTER: "none",
			},
		});
		expect(output).toContain("first-log");
	});

	it("prints no span that ends after shutdown, since the console processor stops too", async () => {
		const output = await consoleRun({
			afterShutdown: () =>
				trace.getTracer("test").startSpan("after-shutdown").end(),
			emit: () => trace.getTracer("test").startSpan("before-shutdown").end(),
			env: {
				OTEL_LOGS_EXPORTER: "none",
				OTEL_METRICS_EXPORTER: "none",
				OTEL_TRACES_EXPORTER: "console",
			},
		});
		expect(output).toContain("before-shutdown");
		expect(output).not.toContain("after-shutdown");
	});
});
