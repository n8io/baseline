import type { ReadWriteLogRecord } from "@opentelemetry/sdk-logs";
import { describe, expect, it } from "vitest";
import { SimpleLogRecordProcessorFlushed } from "./simple-log-record-processor-flushed.ts";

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
