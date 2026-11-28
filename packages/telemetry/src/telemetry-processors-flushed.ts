import { SimpleLogRecordProcessor } from "@opentelemetry/sdk-logs";
import { SimpleSpanProcessor } from "@opentelemetry/sdk-trace";

// The SDK's simple processors stop their exporter at shutdown without waiting for the exports
// still pending, and an export waits while the resource's async attributes resolve. Spans and logs
// that ended just before shutdown, as in a short script, were lost. These flush first.

/** A SimpleSpanProcessor whose shutdown waits for its pending exports, then stops the exporter. */
export class SimpleSpanProcessorFlushed extends SimpleSpanProcessor {
	override async shutdown(): Promise<void> {
		try {
			await this.forceFlush();
		} finally {
			await super.shutdown();
		}
	}
}

/** A SimpleLogRecordProcessor whose shutdown waits for its pending exports, then stops the exporter. */
export class SimpleLogRecordProcessorFlushed extends SimpleLogRecordProcessor {
	override async shutdown(): Promise<void> {
		try {
			await this.forceFlush();
		} finally {
			await super.shutdown();
		}
	}
}
