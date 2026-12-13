import protobuf from "protobufjs";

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
export const telemetryOtlpProtoTracesData: protobuf.Type =
	dataTypes.lookupType("TracesData");
export const telemetryOtlpProtoMetricsData: protobuf.Type =
	dataTypes.lookupType("MetricsData");
