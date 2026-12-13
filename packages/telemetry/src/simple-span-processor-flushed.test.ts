import type { ReadableSpan } from "@opentelemetry/sdk-trace";
import { describe, expect, it } from "vitest";
import { SimpleSpanProcessorFlushed } from "./simple-span-processor-flushed.ts";
import { telemetryExporterRecord as exporterRecord } from "./telemetry-test-fixtures/telemetry-exporter-record.ts";
import { telemetryResourcePending as resourcePending } from "./telemetry-test-fixtures/telemetry-resource-pending.ts";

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
