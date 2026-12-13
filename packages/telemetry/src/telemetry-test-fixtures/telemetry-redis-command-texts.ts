import { telemetryOtlpAttribute } from "./telemetry-otlp-attribute.ts";
import type { TelemetryOtlpSpan } from "./telemetry-otlp-span.ts";

/** The `db.query.text` of each Redis command span; `redis-connect` is the one span the instrumentation makes with no parent. */
export const telemetryRedisCommandTexts = (
	spans: readonly TelemetryOtlpSpan[],
): readonly (string | undefined)[] =>
	spans
		.filter(
			(span) => span.name.startsWith("redis-") && span.name !== "redis-connect",
		)
		.map((span) => telemetryOtlpAttribute(span, "db.query.text"));
