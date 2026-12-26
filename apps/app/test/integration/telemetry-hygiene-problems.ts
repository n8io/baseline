import type { OtlpMetric, OtlpSpan } from "./otlp-receiver.ts";
import {
	telemetryNameProblem,
	telemetryNameProblemKey,
} from "./telemetry-name-problem.ts";
import { telemetryShapesFind } from "./telemetry-shapes-find.ts";

// A database statement holds `$1` placeholders, never a value: a quoted string or a long number is input.
const literalPattern = /'[^']*'|\b\d{5,}\b/;

// pg-boss writes the queue's name and its own constants ('completed') into the SQL it runs on the `queue` schema,
// and passes a job's data as `$1`. Neither is input. The shapes of personal data are still looked for in it.
const queueStatementPattern = /\bqueue\.[a-z_]+\b/;

// Instrumentation names these after the Redis client, not by the span-name convention; the Packages do not own them.
const instrumentedNames = /^redis-[A-Za-z]+$/;

/** Every way the spans, metrics and exported text an app sent break the OpenTelemetry naming rules or hold personal data. */
export const telemetryHygieneProblems = ({
	metrics,
	texts,
	spans,
}: {
	metrics: readonly OtlpMetric[];
	texts: Readonly<Record<string, string>>;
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
				telemetryNameProblemKey,
			),
			...metrics.map(({ name }) => telemetryNameProblemKey(name)),
			...attributes
				.filter(
					({ key, value }) =>
						key === "db.query.text" &&
						literalPattern.test(value.stringValue ?? "") &&
						!queueStatementPattern.test(value.stringValue ?? ""),
				)
				.map(
					() =>
						"db.query.text holds a literal value; a statement carries $1 placeholders only",
				),
			...Object.entries(texts).flatMap(([name, text]) =>
				telemetryShapesFind(text).map((shape) => `${name} holds a ${shape}`),
			),
		]),
	].filter((problem) => problem !== undefined);
};
