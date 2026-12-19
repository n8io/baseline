import {
	type Context,
	context,
	defaultTextMapGetter,
	SpanKind,
	trace,
} from "@opentelemetry/api";
import { W3CTraceContextPropagator } from "@opentelemetry/core";
import { telemetryScope } from "./telemetry-scope.ts";
import type { TelemetryAttributes } from "./telemetry-span.ts";
import { telemetrySpanErrorSet } from "./telemetry-span-error.ts";

const propagator = new W3CTraceContextPropagator();

/**
 * The context a caller's `traceparent` and `tracestate` name, or the active one when `carrier`
 * holds neither. For a protocol that carries trace context in its message body, not in HTTP headers.
 */
const parentContext = (carrier: Readonly<Record<string, unknown>>): Context => {
	const headers = Object.fromEntries(
		Object.entries(carrier).filter(
			(entry): entry is [string, string] => typeof entry[1] === "string",
		),
	);
	return "traceparent" in headers
		? propagator.extract(context.active(), headers, defaultTextMapGetter)
		: context.active();
};

/**
 * Runs `work` in a SERVER span named `name`, the child of the span `carrier`'s `traceparent` names
 * (else of the active one), and returns what it returns. For a unit of work a client asked for
 * inside a request that HTTP instrumentation already times, such as one JSON-RPC message. A throw sets
 * status Error and `error.type`, and is rethrown. Attributes set inside `work` land on this span.
 */
export const telemetrySpanServerRun = <T>({
	attributes,
	carrier,
	name,
	work,
}: {
	attributes: TelemetryAttributes;
	carrier?: Readonly<Record<string, unknown>> | null;
	name: string;
	work: () => Promise<T> | T;
}): Promise<T> =>
	trace
		.getTracer(telemetryScope)
		.startActiveSpan(
			name,
			{ attributes, kind: SpanKind.SERVER },
			parentContext(carrier ?? {}),
			async (span) => {
				try {
					return await work();
				} catch (error) {
					telemetrySpanErrorSet(span, error);
					throw error;
				} finally {
					span.end();
				}
			},
		);
