import { describe, expect, it } from "vitest";
import { telemetryExportsNothing } from "./telemetry-exporters.ts";

const none = {
	OTEL_LOGS_EXPORTER: "none",
	OTEL_METRICS_EXPORTER: "none",
	OTEL_TRACES_EXPORTER: "none",
};

describe("telemetryExportsNothing", () => {
	it("is true when every signal's exporter is none", () => {
		expect(telemetryExportsNothing(none)).toBe(true);
	});

	it("is false when any one signal still has an exporter", () => {
		expect(
			telemetryExportsNothing({ ...none, OTEL_TRACES_EXPORTER: "otlp" }),
		).toBe(false);
	});

	it("is false when a signal is unset, which is OTel's default exporter", () => {
		expect(
			telemetryExportsNothing({
				OTEL_LOGS_EXPORTER: "none",
				OTEL_METRICS_EXPORTER: "none",
			}),
		).toBe(false);
	});
});
