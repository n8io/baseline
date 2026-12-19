import { context, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import {
	InMemorySpanExporter,
	SimpleSpanProcessor,
	TracerProvider,
} from "@opentelemetry/sdk-trace";

/** What the telemetry preload registers in every process, for a test: a context manager and a tracer provider that keeps its spans. */
export const mcpTelemetryExporter: InMemorySpanExporter =
	new InMemorySpanExporter();
context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
trace.setGlobalTracerProvider(
	new TracerProvider({
		spanProcessors: [
			new SimpleSpanProcessor({ exporter: mcpTelemetryExporter }),
		],
	}),
);
