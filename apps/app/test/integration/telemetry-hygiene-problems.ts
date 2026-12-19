import type { OtlpMetric, OtlpSpan } from "./otlp-receiver.ts";
import {
	telemetryNameKeyProblem,
	telemetryNameProblem,
} from "./telemetry-name-problem.ts";
import { telemetryShapesFind } from "./telemetry-shapes-find.ts";

// A database statement holds `$1` placeholders, never a value: a quoted string or a long number is input.
const literalPattern = /'[^']*'|\b\d{5,}\b/;

// Instrumentation names these after the Redis client, not by the span-name convention; the Packages do not own them.
const instrumentedNames = /^redis-[A-Za-z]+$/;

/** Every way the spans, metrics and signal text an app sent break the OpenTelemetry naming rules or hold personal data. */
export const telemetryHygieneProblems = ({
	metrics,
	signals,
	spans,
}: {
	metrics: readonly OtlpMetric[];
	signals: Readonly<Record<string, string>>;
	spans: readonly OtlpSpan[];
}): string[] => {
	const attributes = spans.flatMap((span) => span.attributes);
	const metricKeys = metrics.flatMap((metric) =>
		(metric.histogram?.dataPoints ?? []).flatMap((point) =>
			point.attributes.map(({ key }) => key),
		),
	);
	return [
		...new Set([
			...spans
				.filter(({ name }) => !instrumentedNames.test(name))
				.map(({ name }) => telemetryNameProblem(name)),
			...[...attributes.map(({ key }) => key), ...metricKeys].map(
				telemetryNameKeyProblem,
			),
			...metrics.map(({ name }) => telemetryNameKeyProblem(name)),
			...attributes
				.filter(
					({ key, value }) =>
						key === "db.query.text" &&
						literalPattern.test(value.stringValue ?? ""),
				)
				.map(
					() =>
						"db.query.text holds a literal value; a statement carries $1 placeholders only",
				),
			...Object.entries(signals).flatMap(([signal, text]) =>
				telemetryShapesFind(text).map((shape) => `${signal} holds a ${shape}`),
			),
		]),
	].filter((problem) => problem !== undefined);
};
