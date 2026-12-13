import type { TelemetryOtlpSpan } from "./telemetry-otlp-span.ts";

/** A string attribute of a span, or undefined when the span or the attribute is missing. */
export const telemetryOtlpAttribute = (
	span: TelemetryOtlpSpan | undefined,
	key: string,
): string | undefined =>
	span?.attributes.find((item) => item.key === key)?.value.stringValue;
