import { describe, expect, it } from "vitest";
import { telemetryIsNoop } from "./telemetry-is-noop.ts";

const none = {
	OTEL_LOGS_EXPORTER: "none",
	OTEL_METRICS_EXPORTER: "none",
	OTEL_TRACES_EXPORTER: "none",
};

describe("telemetryIsNoop", () => {
	it("is true when every signal's exporter is none", () => {
		expect(telemetryIsNoop(none)).toBe(true);
	});

	it("is false when any one signal still has an exporter", () => {
		expect(telemetryIsNoop({ ...none, OTEL_TRACES_EXPORTER: "otlp" })).toBe(
			false,
		);
	});

	it("is false when a signal is unset, which is OTel's default exporter", () => {
		expect(
			telemetryIsNoop({
				OTEL_LOGS_EXPORTER: "none",
				OTEL_METRICS_EXPORTER: "none",
			}),
		).toBe(false);
	});
});
