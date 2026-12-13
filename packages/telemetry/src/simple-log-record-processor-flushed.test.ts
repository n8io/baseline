import type { ReadWriteLogRecord } from "@opentelemetry/sdk-logs";
import { describe, expect, it } from "vitest";
import { SimpleLogRecordProcessorFlushed } from "./simple-log-record-processor-flushed.ts";
import { telemetryExporterRecord as exporterRecord } from "./telemetry-test-fixtures/telemetry-exporter-record.ts";
import { telemetryResourcePending as resourcePending } from "./telemetry-test-fixtures/telemetry-resource-pending.ts";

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
