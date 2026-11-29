// The OpenTelemetry exporter variables, one per signal. `none` on a signal turns it off (OTel's env
// semantics); `none` on every signal means the SDK would export nothing.
const exporterVariables = [
	"OTEL_LOGS_EXPORTER",
	"OTEL_METRICS_EXPORTER",
	"OTEL_TRACES_EXPORTER",
] as const;

// True when every signal's exporter is `none`. An unset variable is OTel's default (otlp), so it is not none.
export const telemetryExportsNothing = (
	env: Readonly<Partial<Record<string, string>>> = process.env,
): boolean => exporterVariables.every((name) => env[name] === "none");
