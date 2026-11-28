import type { ReadWriteLogRecord } from "@opentelemetry/sdk-logs";
import type { ReadableSpan } from "@opentelemetry/sdk-trace";
import { describe, expect, it } from "vitest";
import {
	SimpleLogRecordProcessorFlushed,
	SimpleSpanProcessorFlushed,
} from "./telemetry-processors-flushed.ts";

type ExportCallback = (result: { code: number; error?: Error }) => void;

// An exporter that records what happened to it, in order, and answers every export with `code`.
const exporterRecord = (code = 0) => {
	const events: string[] = [];
	return {
		events,
		exporter: {
			forceFlush: async () => undefined,
			export: (_items: unknown[], done: ExportCallback) => {
				events.push("export");
				done(code === 0 ? { code } : { code, error: new Error("refused") });
			},
			shutdown: async () => {
				events.push("shutdown");
			},
		},
	};
};

// A resource whose async attributes resolve only when the test says so, as on the SDK's first start.
const resourcePending = () => {
	const { promise, resolve } = Promise.withResolvers<void>();
	return {
		resolve,
		resource: {
			asyncAttributesPending: true,
			attributes: {},
			waitForAsyncAttributes: () => promise,
		},
	};
};

describe("SimpleSpanProcessorFlushed", () => {
	const spanEnd = (
		processor: SimpleSpanProcessorFlushed,
		resource: unknown,
	): void => {
		processor.onEnd({
			resource,
			spanContext: () => ({ spanId: "1", traceFlags: 1, traceId: "1" }),
		} as unknown as ReadableSpan);
	};

	it("exports a span still waiting on the resource before it stops the exporter", async () => {
		const { events, exporter } = exporterRecord();
		const processor = new SimpleSpanProcessorFlushed({ exporter });
		const { resolve, resource } = resourcePending();
		spanEnd(processor, resource);
		const shutdown = processor.shutdown();
		resolve();
		await shutdown;
		expect(events).toEqual(["export", "shutdown"]);
	});

	it("still stops the exporter when the pending export fails, and says so", async () => {
		const { events, exporter } = exporterRecord(1);
		const processor = new SimpleSpanProcessorFlushed({ exporter });
		const { resolve, resource } = resourcePending();
		spanEnd(processor, resource);
		const shutdown = processor.shutdown();
		resolve();
		await expect(shutdown).rejects.toThrow("refused");
		expect(events).toEqual(["export", "shutdown"]);
	});
});

describe("SimpleLogRecordProcessorFlushed", () => {
	it("exports a log record still waiting on the resource before it stops the exporter", async () => {
		const { events, exporter } = exporterRecord();
		const processor = new SimpleLogRecordProcessorFlushed({ exporter });
		const { resolve, resource } = resourcePending();
		processor.onEmit({ resource } as unknown as ReadWriteLogRecord);
		const shutdown = processor.shutdown();
		resolve();
		await shutdown;
		expect(events).toEqual(["export", "shutdown"]);
	});
});
