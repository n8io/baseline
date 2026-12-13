import type { IncomingMessage } from "node:http";
import protobuf from "protobufjs";

export type OtlpSpan = {
	attributes: { key: string; value: { stringValue?: string } }[];
	kind: number;
	name: string;
};

type TracesObject = {
	resourceSpans?: { scopeSpans: { spans: OtlpSpan[] }[] }[];
};
type MetricsObject = {
	resourceMetrics?: { scopeMetrics: { metrics: { name: string }[] }[] }[];
};

// The OTLP fields the tests read; decoding skips every other field.
const dataTypes = protobuf.parse(`
syntax = "proto3";
message AnyValue { string string_value = 1; ArrayValue array_value = 5; }
message ArrayValue { repeated AnyValue values = 1; }
message KeyValue { string key = 1; AnyValue value = 2; }
message Span { string name = 5; int32 kind = 6; repeated KeyValue attributes = 9; }
message ScopeSpans { repeated Span spans = 2; }
message ResourceSpans { repeated ScopeSpans scope_spans = 2; }
message TracesData { repeated ResourceSpans resource_spans = 1; }
message Metric { string name = 1; }
message ScopeMetrics { repeated Metric metrics = 2; }
message ResourceMetrics { repeated ScopeMetrics scope_metrics = 2; }
message MetricsData { repeated ResourceMetrics resource_metrics = 1; }
`).root;
const tracesData = dataTypes.lookupType("TracesData");
const metricsData = dataTypes.lookupType("MetricsData");

/** The whole body of a request. */
export const requestBodyRead = async (
	request: IncomingMessage,
): Promise<Buffer> => {
	const chunks: Buffer[] = [];
	for await (const chunk of request) {
		chunks.push(chunk);
	}
	return Buffer.concat(chunks);
};

/** Every span in an OTLP/HTTP protobuf traces body. */
export const otlpSpansDecode = (body: Buffer): OtlpSpan[] => {
	const { resourceSpans = [] }: TracesObject = tracesData.toObject(
		tracesData.decode(body),
		{ arrays: true },
	);
	return resourceSpans.flatMap(({ scopeSpans }) =>
		scopeSpans.flatMap(({ spans }) => spans),
	);
};

/** Every metric name in an OTLP/HTTP protobuf metrics body. */
export const otlpMetricNamesDecode = (body: Buffer): string[] => {
	const { resourceMetrics = [] }: MetricsObject = metricsData.toObject(
		metricsData.decode(body),
		{ arrays: true },
	);
	return resourceMetrics.flatMap(({ scopeMetrics }) =>
		scopeMetrics.flatMap(({ metrics }) => metrics.map(({ name }) => name)),
	);
};

/** A string attribute of a span, or undefined when the span or the attribute is missing. */
export const otlpAttribute = (
	span: OtlpSpan | undefined,
	key: string,
): string | undefined =>
	span?.attributes.find((item) => item.key === key)?.value.stringValue;
